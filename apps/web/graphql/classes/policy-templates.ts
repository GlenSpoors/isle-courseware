import type { PolicyPage } from "@/models/CoursePolicy";

/**
 * Starting points for a course's academic policy pages. They are templates, not legal or
 * regulatory advice: every [square bracket] is for the course owner to decide, and an
 * accredited course should have them checked against its accreditor's requirements.
 */
export const POLICY_TEMPLATES: PolicyPage[] = [
    {
        key: "assessment",
        title: "Assessment and grading",
        visible: true,
        body: `How you are assessed in this course.

Assessments: [list the assessments, what each is worth and when it is due].

Marks: each assessment is marked out of [maximum]. Your marks are released to you by your mentor when marking is finished, and are not final until then.

Grades: [describe the grading scale, e.g. what mark is a pass].

Late work: [describe the penalty, if any, and how to ask for an extension].

Feedback: you will receive feedback on each assessment within [number] days of handing it in.`,
    },
    {
        key: "special-consideration",
        title: "Extensions and special consideration",
        visible: true,
        body: `If illness, injury, family or other circumstances outside your control affect your attendance or your work, you can ask for an extension or special consideration.

How to ask: [who to contact and how], as early as you can and before the due date where possible.

What to include: [what evidence is needed, if any].

Decision: you will be told the outcome within [number] days.`,
    },
    {
        key: "appeals",
        title: "Appeals",
        visible: true,
        body: `If you disagree with a mark, a grade or another academic decision, you may appeal it.

Step 1, talk to your mentor: [describe an informal review, and the time limit].

Step 2, formal appeal: if it is still unresolved, submit a written appeal to [name or role] within [number] days of the decision, saying what you are appealing and why, with any supporting material.

Step 3, outcome: your appeal will be considered by [who] who was not involved in the original decision. You will receive a written decision within [number] days, with reasons.

Further review: [describe any external review available].

You will not be disadvantaged for making an appeal in good faith.`,
    },
    {
        key: "academic-integrity",
        title: "Academic integrity",
        visible: true,
        body: `The work you hand in must be your own, and the work of others must be acknowledged.

What counts as a breach: [e.g. copying, having someone else do your work, using unacknowledged material or AI-generated text where not allowed].

What happens: [describe how a concern is raised, how you can respond, and the possible outcomes].`,
    },
    {
        key: "complaints",
        title: "Complaints and grievances",
        visible: true,
        body: `If you have a complaint about the course, a mentor, another student or how you were treated, we want to hear it.

How to complain: [contact and method]. You can ask for someone to support you.

What happens next: we will acknowledge it within [number] days and tell you the outcome within [number] days. Your complaint is handled confidentially, and you will not be penalised for making it.`,
    },
    {
        key: "attendance",
        title: "Attendance and participation",
        visible: true,
        body: `Attendance requirements: [e.g. the percentage required, and what counts as attending].

Attendance is recorded for each class meeting. If you cannot attend, tell [who] as early as you can. Excused absences are recorded as excused.

If your attendance falls below [percentage] you will be contacted by [who].`,
    },
    {
        key: "withdrawal",
        title: "Withdrawing, deferring and refunds",
        visible: true,
        body: `How to withdraw or defer: [contact and method].

Dates: [last date to withdraw without penalty].

Refunds: [describe, in line with the terms of sale and Australian Consumer Law].

Your enrolment record will show the date and status of any withdrawal or deferral.`,
    },
    {
        key: "records",
        title: "Your records and privacy",
        visible: true,
        body: `We keep a record of your enrolment, attendance, marks and feedback for [period] so that we can show your results and deal with appeals.

You can ask to see your own record at any time: [contact]. See the Privacy Policy for how your personal information is handled.`,
    },
];
