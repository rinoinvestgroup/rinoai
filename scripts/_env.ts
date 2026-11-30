// Loads .env.local (then .env) before anything else touches process.env
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ quiet: true });
