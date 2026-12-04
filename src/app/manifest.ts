import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "GamesSurEarn - Play Games, Watch Ads & Earn Rewards",
    short_name: "GamesSurEarn",
    description:
      "Play arcade mini-games, complete tasks, stream rewarded ads, and redeem coins for gift cards and cryptocurrency.",
    start_url: "/",
    display: "standalone",
    background_color: "#F5F7FA",
    theme_color: "#1769D2",
    orientation: "portrait",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
