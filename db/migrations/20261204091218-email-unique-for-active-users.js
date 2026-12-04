"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
	async up(queryInterface, Sequelize) {
		const [constraints] = await queryInterface.sequelize.query(`
		SELECT conname
		FROM pg_constraint
		WHERE conrelid = 'users'::regclass
		  AND contype = 'u'
		  AND pg_get_constraintdef(oid) = 'UNIQUE (email)'
	`);

		for (const { conname } of constraints) {
			await queryInterface.sequelize.query(
				`ALTER TABLE users DROP CONSTRAINT "${conname}"`,
			);
		}

		await queryInterface.addIndex("users", ["email"], {
			unique: true,
			name: "users_email_active_unique",
			where: { deleted_at: null },
		});
	},

	async down(queryInterface, Sequelize) {
		await queryInterface.removeIndex("users", "users_email_active_unique");

		await queryInterface.sequelize.query(
			"ALTER TABLE users ADD CONSTRAINT users_email_key UNIQUE (email)",
		);
	},
};
