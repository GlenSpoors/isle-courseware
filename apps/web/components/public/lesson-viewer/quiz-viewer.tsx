import {
    Address,
    Question,
    Quiz as QuizContent,
} from "@courselit/common-models";
import { FetchBuilder } from "@courselit/utils";
import { ChangeEvent, useContext, useEffect, useState } from "react";
import {
    TOAST_TITLE_ERROR,
    QUIZ_VIEWER_EVALUATE_BTN,
    QUIZ_VIEWER_EVALUATE_BTN_LOADING,
    TOAST_QUIZ_FAIL_MESSAGE,
    TOAST_QUIZ_PASS_MESSAGE,
    QUIZ_SCORE_PREFIX_MESSAGE,
} from "@/ui-config/strings";
import { Form, useToast } from "@courselit/components-library";
import { Button, Header2, Text1 } from "@courselit/page-primitives";
import { ThemeContext } from "@components/contexts";

interface QuizViewerProps {
    lessonId: string;
    content: QuizContent;
    address: Address;
}

export default function QuizViewer({
    content,
    lessonId,
    address,
}: QuizViewerProps) {
    const { questions } = content;
    const [answers, setAnswers] = useState<number[][]>([
        ...content.questions.map((item) => []),
    ]);
    const [loading, setLoading] = useState(false);
    const { toast } = useToast();
    const { theme } = useContext(ThemeContext);
    const [mine, setMine] = useState<{
        attempts: number;
        bestScore: number;
        pass: boolean;
    } | null>(null);
    const [last, setLast] = useState<{ pass: boolean; score: number } | null>(
        null,
    );

    const loadResult = async () => {
        try {
            const response: any = await new FetchBuilder()
                .setUrl(`${address.backend}/api/graph`)
                .setPayload({
                    query: `query ($id: String!) { r: getMyQuizResult(lessonId: $id) { attempts bestScore pass } }`,
                    variables: { id: lessonId },
                })
                .setIsGraphQLEndpoint(true)
                .build()
                .exec();
            setMine(response.r ?? null);
        } catch (e) {
            // Signed-out visitors and previews have no results to show.
        }
    };
    useEffect(() => {
        loadResult();
    }, [lessonId]);
    const percent = (score: number) => `${Math.round(score * 10) / 10}%`;

    const setAnswerForQuestion = (
        checked: boolean,
        questionIndex: number,
        optionIndex: number,
    ) => {
        const question = questions[questionIndex];
        const newAnswers = [...answers];

        if (question.type === "single") {
            // For single choice, replace the entire array with the selected option
            newAnswers[questionIndex] = checked ? [optionIndex] : [];
        } else {
            // For multiple choice, add/remove from the array
            if (checked) {
                if (!newAnswers[questionIndex].includes(optionIndex)) {
                    newAnswers[questionIndex].push(optionIndex);
                }
            } else {
                const index = newAnswers[questionIndex].indexOf(optionIndex);
                if (index > -1) {
                    newAnswers[questionIndex].splice(index, 1);
                }
            }
        }

        setAnswers(newAnswers);
    };

    const evaluate = async (e: any) => {
        e.preventDefault();

        const mutation = `
        mutation {
            result: evaluateLesson(
                id: "${lessonId}",
                answers: {
                    answers: ${JSON.stringify(answers)}
                }
            ) {
                pass,
                score,
                requiresPassingGrade,
                passingGrade
            }
        }
        `;
        const fetch = new FetchBuilder()
            .setUrl(`${address.backend}/api/graph`)
            .setPayload(mutation)
            .setIsGraphQLEndpoint(true)
            .build();

        try {
            setLoading(true);
            const response = await fetch.exec();

            if (response.result) {
                const { pass, score, passingGrade } = response.result;
                setLast({ pass, score });
                loadResult();
                if (pass) {
                    toast({
                        title: TOAST_QUIZ_PASS_MESSAGE,
                        description: `${QUIZ_SCORE_PREFIX_MESSAGE} ${score.toFixed(2)} points.`,
                    });
                } else {
                    toast({
                        title: TOAST_QUIZ_FAIL_MESSAGE,
                        description: `${QUIZ_SCORE_PREFIX_MESSAGE} ${score.toFixed(2)} points. Requires ${passingGrade} points.`,
                        variant: "destructive",
                    });
                }
            }
        } catch (err: any) {
            toast({
                title: TOAST_TITLE_ERROR,
                description: err.message,
                variant: "destructive",
            });
        } finally {
            setLoading(false);
        }
    };

    return (
        <Form onSubmit={evaluate}>
            {questions.map((question: Question, questionIndex: number) => (
                <fieldset className="flex flex-col mb-8" key={questionIndex}>
                    <Header2 theme={theme.theme} className="mb-4">
                        {questionIndex + 1}. {question.text}
                    </Header2>
                    {question.options.map((option, index: number) => (
                        <label
                            className="flex items-center min-h-8 mb-1 cursor-pointer"
                            key={index}
                        >
                            <input
                                type={
                                    question.type === "single"
                                        ? "radio"
                                        : "checkbox"
                                }
                                className="mr-2 h-4 w-4 shrink-0"
                                name={
                                    question.type === "single"
                                        ? `question-${questionIndex}`
                                        : undefined
                                }
                                checked={answers[questionIndex].includes(index)}
                                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                                    setAnswerForQuestion(
                                        e.target.checked,
                                        questionIndex,
                                        index,
                                    )
                                }
                            />
                            <Text1 theme={theme.theme}>{option.text}</Text1>
                        </label>
                    ))}
                </fieldset>
            ))}
            {(last || mine) && (
                <div
                    role="status"
                    data-testid="quiz-result"
                    className="mb-4 rounded-md border p-3 text-sm"
                >
                    {last && (
                        <p className="font-semibold">
                            {last.pass
                                ? `Passed: you scored ${percent(last.score)}.`
                                : `Not passed: you scored ${percent(last.score)}${content.requiresPassingGrade ? `, and need ${content.passingGrade}%` : ""}. You can try again.`}
                        </p>
                    )}
                    {mine && (
                        <p>
                            {`Your best score: ${percent(mine.bestScore)} (${mine.pass ? "passed" : "not passed yet"}) from ${mine.attempts} ${mine.attempts === 1 ? "attempt" : "attempts"}.`}
                        </p>
                    )}
                </div>
            )}
            <div>
                <Button type="submit" disabled={loading} theme={theme.theme}>
                    {loading
                        ? QUIZ_VIEWER_EVALUATE_BTN_LOADING
                        : QUIZ_VIEWER_EVALUATE_BTN}
                </Button>
            </div>
        </Form>
    );
}
