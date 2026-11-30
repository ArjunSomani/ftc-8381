import { ImageResponse } from "next/og";
import { TEAM_NUMBER, LEAGUE_NAME, SEASON_LABEL } from "@/lib/constants";

export const alt = `Team ${TEAM_NUMBER} — ${SEASON_LABEL}`;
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
          background: "#15120b",
          color: "#f3ead8",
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
              background: "#f5a623",
              borderRadius: 8,
            }}
          />
          <div style={{ fontSize: 30, color: "#a89a7c" }}>FIRST Tech Challenge</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 120, fontWeight: 800, letterSpacing: -4 }}>
            {`Team ${TEAM_NUMBER}`}
          </div>
          <div style={{ fontSize: 40, color: "#f5a623", fontWeight: 600 }}>
            {`Season Tracker · ${SEASON_LABEL}`}
          </div>
        </div>

        <div style={{ fontSize: 30, color: "#a89a7c" }}>{`${LEAGUE_NAME} · San Mateo, CA`}</div>
      </div>
    ),
    { ...size },
  );
}
