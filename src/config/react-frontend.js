'use strict';

const fs = require('node:fs');
const path = require('node:path');

const frontendDirectory = path.join(__dirname, '..', '..', 'frontend');
const frontendPublicDirectory = path.join(frontendDirectory, 'public');
const frontendDistDirectory = path.join(frontendDirectory, 'dist');
const frontendAssetsDirectory = path.join(frontendDistDirectory, 'react-assets');
const frontendIndexPath = path.join(frontendDistDirectory, 'index.html');

function getFrontendIndexPath(distDir = frontendDistDirectory) {
  const candidate = path.join(distDir, 'index.html');
  return fs.existsSync(candidate) ? candidate : null;
}

function getFrontendStaticDir(subDir) {
  const built = path.join(frontendDistDirectory, subDir);
  if (fs.existsSync(built)) return built;
  return path.join(frontendPublicDirectory, subDir);
}

module.exports = {
  frontendDirectory,
  frontendPublicDirectory,
  frontendDistDirectory,
  frontendAssetsDirectory,
  frontendIndexPath,
  getFrontendIndexPath,
  getFrontendStaticDir
};
