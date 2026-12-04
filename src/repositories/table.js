import { Transaction } from "sequelize";
import { Table, TableType } from "../models/index.js";

export default class TableRepository {
	static async create(data) {
		return await Table.create(data);
	}

	static async findAll({ limit, offset }) {
		return await Table.findAndCountAll({
			where: {
				deletedAt: null,
			},
			limit: limit,
			offset: offset,
			order: [["createdAt", "DESC"]],
			include: [
				{
					model: TableType,
					as: "tableType",
					attributes: ["name", "description", "markup"],
				},
			],
		});
	}

	static async findById(id, transaction) {
		return await Table.findOne({
			where: {
				id: id,
				deletedAt: null,
			},
			include: [
				{
					model: TableType,
					as: "tableType",
					attributes: ["name", "description", "markup"],
				},
			],
			transaction,
		});
	}

	static async findByIdForUpdate(id, transaction) {
		return await Table.findByPk(id, {
			transaction,
			lock: Transaction.LOCK.UPDATE,
		});
	}

	static async findByNumber(tableNumber) {
		return await Table.findOne({
			where: {
				tableNumber: tableNumber,
				deletedAt: null,
			},
		});
	}

	static async countByTableTypeId(tableTypeId) {
		return await Table.count({ where: { tableTypeId } });
	}

	static async update(table, data, transaction) {
		return await table.update(data, { transaction });
	}

	static async softDelete(table, transaction) {
		return await table.destroy({ transaction });
	}
}
