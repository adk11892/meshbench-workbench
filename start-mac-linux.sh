#!/usr/bin/env bash
set -e
echo "Installing dependencies (first run only)..."
npm install
echo "Starting MeshBench on http://localhost:8080 ..."
npm run dev
