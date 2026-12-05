import jwt from "jsonwebtoken";
import { AppError } from "../errors/AppError.js";

const JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET;

export default function authMiddleware(req, resp, next) {
	const authorization = req.headers.authorization;

	if (!authorization || !authorization.startsWith("Bearer ")) {
		throw AppError.unauthorized("Access token is required");
	}

	const accessToken = authorization.split(" ")[1];

	try {
		const payload = jwt.verify(accessToken, JWT_ACCESS_SECRET);

		req.user = { id: payload.id, role: payload.role };
	} catch (error) {
		throw AppError.unauthorized(
			error.name === "TokenExpiredError"
				? "Access token expired"
				: "Invalid access token",
		);
	}
	next();
}
