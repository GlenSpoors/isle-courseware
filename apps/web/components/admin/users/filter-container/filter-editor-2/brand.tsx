import {
    Button,
    Form,
    FormSubmit,
    Select,
} from "@courselit/components-library";
import { POPUP_CANCEL_ACTION, USER_FILTER_APPLY_BTN } from "@ui-config/strings";
import { useContext, useEffect, useState } from "react";
import { DropdownMenuLabel } from "@components/ui/dropdown-menu";
import { AddressContext } from "@components/contexts";
import { FetchBuilder } from "@courselit/utils";

interface BrandFilterEditorProps {
    onApply: (...args: any[]) => any;
}

/** People connected to a brand: they bought one of its products, or have a membership that includes it. */
export default function BrandFilterEditor({ onApply }: BrandFilterEditorProps) {
    const address = useContext(AddressContext);
    const [condition, setCondition] = useState("Has a product of");
    const [brands, setBrands] = useState<string[]>([]);
    const [brand, setBrand] = useState("");

    useEffect(() => {
        (async () => {
            try {
                const r = await new FetchBuilder()
                    .setUrl(`${address.backend}/api/graph`)
                    .setPayload({ query: `query { b: getBrandNames }` })
                    .setIsGraphQLEndpoint(true)
                    .build()
                    .exec();
                setBrands(r?.b ?? []);
                if (r?.b?.length) setBrand(r.b[0]);
            } catch {
                setBrands([]);
            }
        })();
    }, [address.backend]);

    const onSubmit = (e: any) => {
        e.preventDefault();
        const buttonName = e.nativeEvent.submitter.name;
        if (buttonName === "apply" && brand) {
            onApply({ condition, value: brand, valueLabel: brand });
        } else {
            onApply();
        }
    };

    return (
        <Form className="flex flex-col gap-2 p-2" onSubmit={onSubmit}>
            <DropdownMenuLabel>Brand</DropdownMenuLabel>
            <Select
                value={condition}
                onChange={setCondition}
                title=""
                options={[
                    { label: "Has a product of", value: "Has a product of" },
                    { label: "Has no product of", value: "Has no product of" },
                ]}
            />
            {brands.length ? (
                <Select
                    value={brand}
                    onChange={setBrand}
                    title=""
                    options={brands.map((b) => ({ label: b, value: b }))}
                />
            ) : (
                <p className="text-sm text-muted-foreground">No brands yet: give a product a brand first.</p>
            )}
            <p className="text-xs text-muted-foreground">
                Bought one of its products, or has a membership that includes the brand (or everything).
            </p>
            <div className="flex justify-between">
                <FormSubmit name="apply" text={USER_FILTER_APPLY_BTN} />
                <Button name="cancel" variant="soft">
                    {POPUP_CANCEL_ACTION}
                </Button>
            </div>
        </Form>
    );
}
