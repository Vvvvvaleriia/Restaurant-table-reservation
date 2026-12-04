import { AppError } from "../errors/AppError.js";

export default function validateBodyMiddleware(req, resp, next) {
	if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
		throw AppError.badRequest("Request body must be an object");
	}

	next();
}
