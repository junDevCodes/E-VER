# Troubleshooting Guide

## Camera / WebRTC Issues

### "Camera access denied" / NotAllowedError
- **Cause**: User denied permission or no camera available
- **Fix**:
  1. Check browser permissions (address bar → camera icon)
  2. Ensure HTTPS or localhost (getUserMedia requires secure context)
  3. Check if another app is using the camera

### "NotFoundError: Requested device not found"
- **Cause**: No camera hardware detected
- **Fix**: Check Device Manager / system settings for camera

### Black/frozen video
- **Cause**: Camera stream started but frames not rendering
- **Fix**:
  1. Check `video.readyState >= 2` before drawing
  2. Ensure `video.play()` was called and awaited
  3. Check canvas dimensions match video dimensions

## WebSocket Issues

### "WebSocket connection failed"
- **Cause**: Backend not running or wrong URL
- **Fix**:
  1. Start backend: `cd services/inference && uvicorn main:app --port 8000`
  2. Check Vite proxy config in `vite.config.ts`
  3. Verify WS URL in `useServerTryOn.ts`

### WebSocket disconnects frequently
- **Cause**: Large frames, slow server, or network issues
- **Fix**:
  1. Reduce JPEG quality (lower = smaller frames)
  2. Reduce send FPS (MAX_SEND_FPS)
  3. Check server logs for errors
  4. Add reconnection logic

### CORS errors on WebSocket
- **Cause**: Connecting directly to backend port from frontend port
- **Fix**: Use Vite proxy (already configured in `vite.config.ts`)

## Build / Lint Issues

### "Cannot find module" in TypeScript
- **Fix**: Run `npm install` in `apps/web/`

### ESLint "no-unused-vars" on callback parameters
- **Fix**: Prefix with underscore: `(_event) => ...`

### Vite build fails with "Top-level await"
- **Fix**: Check `tsconfig.json` target is ES2020+

## Performance Issues

### Low FPS (<20fps)
1. Check if another tab/app is using GPU
2. Reduce canvas resolution
3. Check for memory leaks (monitor DevTools → Memory)
4. Disable unnecessary React re-renders

### High latency in server mode (>100ms)
1. Check network: `ping localhost` should be <1ms
2. Profile server: is `process_frame()` slow?
3. Reduce JPEG quality
4. Check if server is CPU-bound (only one worker)

### Memory leak (increasing RAM usage)
- Common causes:
  1. Not revoking object URLs: `URL.revokeObjectURL(old)`
  2. Not cleaning up MediaStream tracks on unmount
  3. Accumulating WebSocket message buffers
- Debug: DevTools → Memory → Take heap snapshots over time

## Development Environment

### npm install fails
- Try: `rm -rf node_modules && npm install`
- Check Node version: need v18+

### Python backend won't start
- Ensure Python 3.10+ is installed
- Create venv: `python -m venv .venv && source .venv/bin/activate`
- Install deps: `pip install -r requirements.txt`
- Windows: use `python` not `python3`
