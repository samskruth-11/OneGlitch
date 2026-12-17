import preview from "../../../../.storybook/preview";
import { Price } from "./price";

const meta = preview.meta({
  title: "Catalog/Price",
  component: Price,
  tags: ["autodocs"],
  args: { paise: 4000 },
  argTypes: { size: { control: "inline-radio", options: ["sm", "md", "lg"] } },
});

/** Whole rupees drop the ".00": "₹40". */
export const WholeRupees = meta.story({});

export const WithPaise = meta.story({ args: { paise: 4550 } });

/** Indian digit grouping: "₹1,23,450". */
export const Large = meta.story({ args: { paise: 12345000 } });

/** Each size where it's used: card, featured product, product page. */
export const Sizes = meta.story({
  render: () => (
    <div className="flex items-baseline gap-6">
      <Price paise={4000} size="sm" />
      <Price paise={45000} size="md" />
      <Price paise={32000} size="lg" />
    </div>
  ),
});
