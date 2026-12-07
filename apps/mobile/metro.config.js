const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");
const config = getDefaultConfig(projectRoot);

config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(workspaceRoot, "node_modules"),
];

const forced = new Set(["react", "react/jsx-runtime", "react/jsx-dev-runtime", "react-dom", "react-dom/client"]);
const tvControlsStub = path.join(projectRoot, "src/mux-tv-controls-stub.tsx");
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (forced.has(moduleName)) {
    return {
      filePath: require.resolve(moduleName, { paths: [path.join(projectRoot, "node_modules")] }),
      type: "sourceFile",
    };
  }
  const origin = context.originModulePath || "";
  if (
    origin.includes(`${path.sep}@mux${path.sep}mux-react-native-player${path.sep}`) &&
    /(?:^|\/)MuxVideoTVControls(?:\.tsx|\.ts|\.js)?$/.test(moduleName)
  ) {
    return { filePath: tvControlsStub, type: "sourceFile" };
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
