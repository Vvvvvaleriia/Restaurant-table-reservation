"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
	async up(queryInterface, Sequelize) {
		await queryInterface.addColumn("table_types", "deleted_at", {
			type: Sequelize.DATE,
			allowNull: true,
		});

		await queryInterface.removeConstraint(
			"table_types",
			"table_types_name_key",
		);

		await queryInterface.addIndex("table_types", ["name"], {
			unique: true,
			name: "table_types_name_active_unique",
			where: { deleted_at: null },
		});
	},

	async down(queryInterface, Sequelize) {
		await queryInterface.removeIndex(
			"table_types",
			"table_types_name_active_unique",
		);

		await queryInterface.addConstraint("table_types", {
			fields: ["name"],
			type: "unique",
			name: "table_types_name_key",
		});

		await queryInterface.removeColumn("table_types", "deleted_at");
	},
};
