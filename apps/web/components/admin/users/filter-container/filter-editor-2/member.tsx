import {
    Button,
    Form,
    FormSubmit,
    Select,
} from "@courselit/components-library";
import {
    POPUP_CANCEL_ACTION,
    USER_FILTER_APPLY_BTN,
    } from "@ui-config/strings";
import { useState } from "react";
import { DropdownMenuLabel } from "@components/ui/dropdown-menu";

interface MemberFilterEditorProps {
    onApply: (...args: any[]) => any;
}

export default function MemberFilterEditor({
    onApply,
}: MemberFilterEditorProps) {
    const [condition, setCondition] = useState(
        "Is a member",
    );

    const onSubmit = (e: any) => {
        e.preventDefault();
        const buttonName = e.nativeEvent.submitter.name;
        if (buttonName === "apply") {
            onApply({ condition, value: "dummy-value" });
        } else {
            onApply();
        }
    };

    return (
        <Form className="flex flex-col gap-2 p-2" onSubmit={onSubmit}>
            <DropdownMenuLabel>
                Membership
            </DropdownMenuLabel>
            <Select
                value={condition}
                onChange={setCondition}
                title=""
                options={[
                    {
                        label: "Is a member",
                        value: "Is a member",
                    },
                    {
                        label: "Is not a member",
                        value: "Is not a member",
                    },
                ]}
            />
            <div className="flex justify-between">
                <FormSubmit name="apply" text={USER_FILTER_APPLY_BTN} />
                <Button name="cancel" variant="soft">
                    {POPUP_CANCEL_ACTION}
                </Button>
            </div>
        </Form>
    );
}
