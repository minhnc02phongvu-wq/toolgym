Write-Host "=== Tool Gym: Build & Tự động cập nhật lên Cloudflare Pages ===" -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) {
  Write-Host "Lỗi build! Hủy triển khai." -ForegroundColor Red
  exit $LASTEXITCODE
}

npx wrangler pages deploy dist --project-name=tool-gym
