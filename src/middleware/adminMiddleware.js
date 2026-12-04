import { AppError } from "../errors/AppError";

export default function adminMiddleware(req, resp, next) {
	if (req.user.role !== "admin") {
		throw AppError.forbidden("Access denied. Admin only");
	}

	next();
}
