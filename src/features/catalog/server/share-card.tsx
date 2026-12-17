// ShareCard: the markup of a product's share image (1200 × 630), drawn by
// next/og (Satori), not by a browser. So: inline styles only (no Tailwind
// classes, no CSS variables), flexbox for every box with children, and
// colours passed in already resolved from tokens.css by the caller.
//
// Layout: the photo as a 630px square on the left (or a plain tile with the
// name when there's no photo, as on the product card); on the right the
// shop, the name (at most three lines), the price, and the brand.
import "server-only";
import { site } from "@/config/site";

export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 };

export type ShareCardColours = {
  background: string;
  foreground: string;
  muted: string;
  mutedForeground: string;
  brand: string;
};

type ShareCardProps = {
  shopName: string;
  name: string;
  /** Already formatted: "₹450". */
  price: string;
  /** A data URL the generator can draw, or null for the plain tile. */
  photo: string | null;
  colours: ShareCardColours;
};

const SQUARE = SHARE_IMAGE_SIZE.height;
const NAME_SIZE = 60;
const NAME_LINE_HEIGHT = 1.1;

export function ShareCard({
  shopName,
  name,
  price,
  photo,
  colours,
}: ShareCardProps) {
  return (
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100%",
        background: colours.background,
        color: colours.foreground,
      }}
    >
      {photo ? (
        // next/og draws <img> itself; next/image doesn't apply here.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" width={SQUARE} height={SQUARE} />
      ) : (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: SQUARE,
            height: SQUARE,
            padding: 48,
            background: colours.muted,
            color: colours.mutedForeground,
            fontSize: 56,
            textAlign: "center",
          }}
        >
          {name}
        </div>
      )}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          padding: "56px 56px 48px",
        }}
      >
        <div style={{ fontSize: 30, color: colours.mutedForeground }}>
          {shopName}
        </div>
        <div
          style={{
            marginTop: 20,
            fontSize: NAME_SIZE,
            lineHeight: NAME_LINE_HEIGHT,
            letterSpacing: "-0.01em",
            // At most three lines; a longer name is cut by the box.
            maxHeight: NAME_SIZE * NAME_LINE_HEIGHT * 3,
            overflow: "hidden",
          }}
        >
          {name}
        </div>
        <div style={{ marginTop: 28, fontSize: 56 }}>{price}</div>
        <div style={{ marginTop: "auto", fontSize: 28, color: colours.brand }}>
          {site.name}
        </div>
      </div>
    </div>
  );
}
