import { InternalUser } from "@courselit/orm-models";
import { Domain } from "./Domain";

export default interface GQLContext {
    user: InternalUser;
    subdomain: Domain;
    address: string;
    // The visitor's address, for limits on what can be asked for without signing in.
    ip?: string;
    // The visitor's browser, as it names itself (access records).
    userAgent?: string;
}
