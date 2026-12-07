#!/usr/bin/env bash
# Stops the demo API and frontend (PostgreSQL keeps running; it is cheap and reused).
pkill -f "uvicorn app.main:create_app" || true
pkill -f "vite.*--mode demo" || true
