#!/bin/bash

# Run formatting script in frontend directory
echo "Formatting frontend..."
(cd frontend && pnpm run format:fix)

# Run formatting script in backend directory
echo "Formatting backend..."
(cd backend && pnpm run format)

echo "Formatting completed."
