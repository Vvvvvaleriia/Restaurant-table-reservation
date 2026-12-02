import {
	UniqueConstraintError,
	ForeignKeyConstraintError,
	ValidationError,
	DatabaseError,
	OptimisticLockError,
} from "sequelize";

export default function errorMiddleware(err, req, resp, next) {
	console.error(err);

	let statusCode = err.status || 500;
	let message = err.status ? err.message : "Internal Server Error";

	if (err instanceof UniqueConstraintError) {
		statusCode = 409;
		message = "Resource already exists";
	} else if (err instanceof ForeignKeyConstraintError) {
		statusCode = 409;

		const isDelete = err.parent?.message?.includes(
			"update or delete on table",
		);
		message = isDelete
			? "Cannot delete: resource is referenced by other records"
			: "Referenced resource does not exist";

		if (!isDelete) statusCode = 400;
	} else if (err instanceof ValidationError) {
		statusCode = 400;
		message = "Validation error";
	} else if (err instanceof OptimisticLockError) {
		statusCode = 409;
		message = "Resource was modified by another request, reload and retry";
	} else if (err instanceof DatabaseError) {
		switch (err.parent?.code) {
			case "23514":
				statusCode = 400;
				message = "Value violates a database constraint";
				break;
			case "23502":
				statusCode = 400;
				message = "Required field is missing";
				break;
			case "22001":
				statusCode = 400;
				message = "Value is to long";
				break;
			case "22P02":
				statusCode = 400;
				message = "Invalid value format";
				break;
		}
	}

	resp.status(statusCode).json({
		status: statusCode >= 500 ? "error" : "fail",
		message,
	});
}
