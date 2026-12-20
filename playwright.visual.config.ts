import config from "./playwright.config";
export default {
  ...config,
  testDir: "tests/visual",
  timeout: 240000,
  use: { ...config.use, trace: "off" },
};
