#!/bin/sh
# Sao lưu CSDL hằng ngày và giữ 30 bản gần nhất.
# Cài cron (chạy 2h sáng): echo "0 2 * * * nitc /opt/nitc/app/deploy/backup.sh" | sudo tee /etc/cron.d/nitc-backup
set -eu
DB=/var/lib/nitc/nitc.db
DIR=/var/lib/nitc/backups
mkdir -p "$DIR"
# .backup tạo bản chụp nhất quán kể cả khi server đang ghi
sqlite3 "$DB" ".backup '$DIR/daily-$(date +%Y%m%d).db'"
ls -1t "$DIR"/daily-*.db | tail -n +31 | xargs -r rm -f
