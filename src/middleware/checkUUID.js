import { AppError } from "../errors/AppError.js";

const UUID =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default function checkUuidMiddleware(req, resp, next) {
	const { id } = req.params;

	if (!UUID.test(id)) {
		throw AppError.badRequest("Invalid UUID");
	}

	next();
}
