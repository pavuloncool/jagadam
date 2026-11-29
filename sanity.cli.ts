import { defineCliConfig } from "sanity/cli";

export default defineCliConfig({
  api: { projectId: "3awqtn6e", dataset: "production" },
  // Studio hostowane przez Sanity: https://jagadam.sanity.studio (npm run studio:deploy)
  studioHost: "jagadam",
  deployment: { appId: "tl048l8v93s7xlo2q2v9l9fi", autoUpdates: true },
});
