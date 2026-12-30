// node payment-keys.mjs check|lock|unlock   (in the queue's container; on the server: bash payment-keys.sh check|lock|unlock)
import mongoose from "mongoose";
import { changeStripeSecrets } from "@courselit/common-logic";

const how = process.argv[2];
if (!["check", "lock", "unlock"].includes(how)) { console.error("Say check, lock or unlock."); process.exit(2); }
let code = 0;
try {
    await mongoose.connect(process.env.DB_CONNECTION_STRING);
    for (const line of await changeStripeSecrets(mongoose.connection.db, how)) console.log(line);
} catch (e) { console.error(`Stopped: ${e.message}`); code = 1; }
await mongoose.disconnect();
process.exit(code);
