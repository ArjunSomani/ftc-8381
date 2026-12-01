import { ImageResponse } from "next/og";
import { TEAM_NUMBER, LEAGUE_NAME, SEASON_LABEL } from "@/lib/constants";

export const alt = `Team ${TEAM_NUMBER} · ${SEASON_LABEL}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OgImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#090b11",
          backgroundImage:
            "radial-gradient(1000px 500px at 85% -10%, rgba(82,150,255,0.35), transparent)",
          color: "#e8ecf5",
          padding: 72,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              display: "flex",
              height: 16,
              width: 64,
              background: "linear-gradient(135deg, #6aa6ff, #2563eb)",
              borderRadius: 8,
            }}
          />
          <div style={{ fontSize: 30, color: "#97a2b8" }}>FIRST Tech Challenge</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 120, fontWeight: 800, letterSpacing: -4, color: "#6aa6ff" }}>
            {`Team ${TEAM_NUMBER}`}
          </div>
          <div style={{ fontSize: 40, color: "#e8ecf5", fontWeight: 600 }}>
            {`Season Tracker · ${SEASON_LABEL}`}
          </div>
        </div>

        <div style={{ fontSize: 30, color: "#97a2b8" }}>{`${LEAGUE_NAME} · San Mateo, CA`}</div>
      </div>
    ),
    { ...size },
  );
}
