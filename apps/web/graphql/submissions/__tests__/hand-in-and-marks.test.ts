import CourseModel from "@/models/Course";
import DomainModel from "@/models/Domain";
import type GQLContext from "@/models/GQLContext";
import LessonModel from "@/models/Lesson";
import UserModel from "@/models/User";
import { addMailJob } from "@/services/queue";
import {
    createAssessment,
    getMarkHistory,
    getMyMarks,
    setMarks,
} from "../../marks/logic";
import {
    addSubmissionFeedback,
    getActivitySubmissions,
    getCourseSubmissions,
    getMySubmission,
    submitActivity,
} from "../logic";

jest.mock("@/services/queue", () => ({
    addMailJob: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("@/services/medialit", () => ({
    getMedia: jest.fn(async (mediaId: string) => ({
        mediaId,
        file: `https://files.test/${mediaId}?for-an-hour`,
    })),
    sealMedia: jest.fn().mockResolvedValue(undefined),
    deleteMedia: jest.fn().mockResolvedValue(undefined),
}));

const tag = `hand-in-${Date.now()}`;
const id = (name: string) => `${tag}-${name}`;

/** Work handed in, its feedback and its mark: who sees what, and when. */
describe("Handing in, feedback and marks", () => {
    const people: Record<string, GQLContext> = {};
    const courseId = id("course");
    const lessonId = id("activity");
    let assessmentId = "";
    let submissionId = "";

    beforeAll(async () => {
        const domain = await DomainModel.create({
            name: id("site"),
            email: `${tag}@example.com`,
        });
        for (const name of ["mentor", "student", "classmate", "stranger"]) {
            const user = await UserModel.create({
                domain: domain._id,
                userId: id(name),
                email: `${name}-${tag}@example.com`,
                name,
                active: true,
                permissions: [],
                unsubscribeToken: id(`${name}-token`),
                purchases: ["student", "classmate"].includes(name)
                    ? [{ courseId, completedLessons: [], accessibleGroups: [] }]
                    : [],
            });
            people[name] = {
                user,
                subdomain: domain,
                address: "https://site.test",
            } as unknown as GQLContext;
        }
        await CourseModel.create({
            domain: domain._id,
            courseId,
            title: "Drawing",
            lessons: [lessonId],
            creatorId: id("mentor"),
            mentors: [id("mentor")],
            cost: 0,
            costType: "free",
            privacy: "public",
            type: "course",
            slug: id("slug"),
            published: true,
            groups: [],
        });
        await LessonModel.create({
            domain: domain._id,
            courseId,
            lessonId,
            title: "Draw a tree",
            type: "activity",
            creatorId: id("mentor"),
            groupId: id("group"),
            published: true,
        });
    });

    it("takes the work of someone in the course only", async () => {
        await expect(
            submitActivity({ lessonId, text: "Mine", ctx: people.stranger }),
        ).rejects.toThrow();
        const mine = await submitActivity({
            lessonId,
            text: "A tree",
            filesJson: JSON.stringify([
                { mediaId: "tree", originalFileName: "tree.png" },
            ]),
            ctx: people.student,
        });
        submissionId = mine.submissionId;
        expect(mine).toMatchObject({ status: "submitted", version: 1 });
    });

    it("gives the student and the mentor a link to the file", async () => {
        const link = "https://files.test/tree?for-an-hour";
        const mine = await getMySubmission(lessonId, people.student);
        expect(mine?.files[0]).toMatchObject({
            originalFileName: "tree.png",
            file: link,
        });
        const [seen] = await getActivitySubmissions(lessonId, people.mentor);
        expect(seen.files[0].file).toBe(link);
        expect(seen.userEmail).toContain("student");
    });

    it("hides it from classmates and refuses strangers the course's list", async () => {
        expect(await getActivitySubmissions(lessonId, people.classmate)).toEqual(
            [],
        );
        await expect(
            getCourseSubmissions(courseId, undefined, people.classmate),
        ).rejects.toThrow();
    });

    it("keeps a mark given with feedback from the student until it is released", async () => {
        const made = await createAssessment({
            courseId,
            title: "Tree",
            maxMark: 20,
            lessonId,
            ctx: people.mentor,
        });
        assessmentId = made.assessmentId;
        await expect(
            addSubmissionFeedback({
                submissionId,
                mark: 21,
                ctx: people.mentor,
            }),
        ).rejects.toThrow("between 0 and 20");
        await addSubmissionFeedback({
            submissionId,
            text: "Good roots",
            status: "done",
            mark: 17,
            ctx: people.mentor,
        });
        const [row] = await getCourseSubmissions(
            courseId,
            "done",
            people.mentor,
        );
        expect(row).toMatchObject({
            activityTitle: "Draw a tree",
            mark: 17,
            markReleased: false,
            assessment: { assessmentId, maxMark: 20 },
        });
        expect(await getMyMarks(people.student)).toEqual([]);
        expect(
            (await getMySubmission(lessonId, people.student))?.feedback,
        ).toMatchObject([{ authorName: "mentor", text: "Good roots" }]);
    });

    it("lets staff release it, tells the student and keeps the history", async () => {
        const entries = JSON.stringify([
            { assessmentId, userId: id("student"), released: true },
        ]);
        await expect(
            setMarks(entries, undefined, people.student),
        ).rejects.toThrow();
        jest.mocked(addMailJob).mockClear();
        expect(await setMarks(entries, "Term 1", people.mentor)).toEqual({
            changed: 1,
        });
        expect(await getMyMarks(people.student)).toMatchObject([
            { courseTitle: "Drawing", title: "Tree", value: 17, maxMark: 20 },
        ]);
        expect(await getMyMarks(people.classmate)).toEqual([]);
        expect(
            await getMarkHistory(assessmentId, id("student"), people.mentor),
        ).toMatchObject([
            { action: "set", from: null, to: 17 },
            { action: "release", from: 17, to: 17, reason: "Term 1" },
        ]);
        await new Promise((r) => setTimeout(r, 200));
        expect(jest.mocked(addMailJob).mock.calls[0][0]).toMatchObject({
            to: [`student-${tag}@example.com`],
        });
    });
});
