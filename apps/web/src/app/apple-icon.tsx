import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";

export const runtime = "nodejs";

export const size = {
  width: 180,
  height: 180,
};

export const contentType = "image/png";

export default async function AppleIcon() {
  const logoPath = path.join(process.cwd(), "public", "bemore_logo.jpg");
  const logo = await readFile(logoPath);
  const src = `data:image/jpeg;base64,${logo.toString("base64")}`;

  return new ImageResponse(
    <div
      style={{
        width: size.width,
        height: size.height,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 36,
        overflow: "hidden",
        background: "#ffffff",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt="BeMore Logo"
        width={size.width}
        height={size.height}
        style={{ objectFit: "cover" }}
      />
    </div>,
    {
      width: size.width,
      height: size.height,
    },
  );
}
