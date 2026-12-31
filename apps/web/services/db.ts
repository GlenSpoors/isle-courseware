import mongoose from "mongoose";
import { MongoClient } from "mongodb";
import { nameMedia } from "@/lib/media-type";

export default async function connectToDatabase(): Promise<MongoClient> {
    if (mongoose.connection.readyState >= 1) {
        return mongoose.connection.getClient() as unknown as MongoClient;
    }

    const options = {
        serverSelectionTimeoutMS: 5000,
    };

    const dbConnection = await mongoose.connect(
        process.env.DB_CONNECTION_STRING || "mongodb://localhost:27017",
        options,
    );
    // A failure here must not keep the site down: it is tried again at the next start.
    await nameMedia(dbConnection.connection.collection("courses") as any).catch((err: any) => console.error(`Media could not be given their type: ${err.message}`));
    return dbConnection.connection.getClient() as unknown as MongoClient;
}
