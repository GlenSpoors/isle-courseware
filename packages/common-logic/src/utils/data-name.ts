/**
 * The name this program writes into things that are kept: the label its locked secrets are made with, calendar entries' numbers.
 * A site moved here from a program that wrote another name there sets DATA_NAME to that name (the same for the web app and the
 * background worker), so what it already has goes on working. Set it once, before anything is saved, and never change it.
 */
export const dataName = (): string => {
    const name = process.env.DATA_NAME || "isle";
    if (!/^[a-z][a-z0-9-]{1,30}$/.test(name)) throw new Error("DATA_NAME may hold only small letters, numbers and dashes.");
    return name;
};
