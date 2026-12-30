// Says so plainly if someone ever asks for a plain-text email, instead of sending a badly made one.
const convert = () => {
    throw new Error("Plain-text emails are not part of this build: packages/html-to-text is a stand-in. Remove its override in package.json to have them.");
};
module.exports = { convert, htmlToText: convert, compile: () => convert };
