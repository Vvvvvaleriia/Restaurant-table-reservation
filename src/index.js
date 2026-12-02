import "./config/index.js";
import "./models/index.js";
import { sequelize } from "./db.js";
import { app } from "./app.js";

const PORT = process.env.PORT;

await sequelize.authenticate();
app.listen(PORT, () => console.log(`Server started on port ${PORT}`));
