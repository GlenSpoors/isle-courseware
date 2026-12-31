import type { Model, Types } from "mongoose";

/** A model whose schema has the paginatedFind static: one page of what a filter finds. */
export interface PaginatedModel<T> extends Model<T> {
    paginatedFind(
        filter: Record<string, unknown>,
        options: { page?: number; limit?: number; sort?: number },
    ): Promise<(T & { _id: Types.ObjectId })[]>;
}
