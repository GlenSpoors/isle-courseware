const graphql = require("graphql");

import users from "./users";
import settings from "./settings";
import menus from "./menus";
import courses from "./courses";
import lessons from "./lessons";
import pages from "./pages";
import mails from "./mails";
import activities from "./activities";
import communities from "./communities";
import paymentplans from "./paymentplans";
import notifications from "./notifications";
import themes from "./themes";
import productDiscussions from "./product-discussions";
import submissions from "./submissions";
import social from "./social";
import quickposts from "./quickposts";
import classes from "./classes";
import marks from "./marks";
import calendar from "./calendar";
import siteevents from "./siteevents";
import ownedElsewhere from "./owned-elsewhere";
import payments from "./payments";
import grades from "./marks/grades";
import orders from "./orders";
import printing from "./printing";
import memberships from "./memberships";
import protection from "./protection";

const schema = new graphql.GraphQLSchema({
    query: new graphql.GraphQLObjectType({
        name: "RootQuery",
        fields: {
            ...users.queries,
            ...lessons.queries,
            ...courses.queries,
            ...settings.queries,
            ...menus.queries,
            ...pages.queries,
            ...mails.queries,
            ...activities.queries,
            ...communities.queries,
            ...paymentplans.queries,
            ...notifications.queries,
            ...themes.queries,
            ...productDiscussions.queries,
            ...submissions.queries,
            ...social.queries,
            ...quickposts.queries,
            ...classes.queries,
            ...marks.queries,
            ...calendar.queries,
            ...siteevents.queries,
            ...ownedElsewhere.queries,
            ...payments.queries,
            ...grades.queries,
            ...orders.queries,
            ...printing.queries,
            ...memberships.queries,
            ...protection.queries,
        },
    }),
    mutation: new graphql.GraphQLObjectType({
        name: "RootMutation",
        fields: {
            ...users.mutations,
            ...lessons.mutations,
            ...courses.mutations,
            ...settings.mutations,
            ...menus.mutations,
            ...pages.mutations,
            ...mails.mutations,
            ...activities.mutations,
            ...communities.mutations,
            ...paymentplans.mutations,
            ...notifications.mutations,
            ...themes.mutations,
            ...productDiscussions.mutations,
            ...submissions.mutations,
            ...social.mutations,
            ...quickposts.mutations,
            ...classes.mutations,
            ...marks.mutations,
            ...calendar.mutations,
            ...siteevents.mutations,
            ...ownedElsewhere.mutations,
            ...payments.mutations,
            ...grades.mutations,
            ...orders.mutations,
            ...printing.mutations,
            ...memberships.mutations,
            ...protection.mutations,
        },
    }),
});

export default schema;
