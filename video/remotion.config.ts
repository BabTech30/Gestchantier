/**
 * Note: When using the Node.JS APIs, the config file
 * doesn't apply. Instead, pass options directly to the APIs.
 *
 * All configuration options: https://remotion.dev/docs/config
 */

import { Config } from "@remotion/cli/config";

Config.setRspack(true);
// Là où le navigateur de Remotion ne passe pas (réseau filtré) : NAVIGATEUR=/chemin/vers/chrome npm run rendu:village
if (process.env.NAVIGATEUR) Config.setBrowserExecutable(process.env.NAVIGATEUR);
Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
Config.setDefaultPremountInSeconds(2);
