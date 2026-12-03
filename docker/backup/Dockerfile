FROM postgres:16-alpine
RUN apk add --no-cache bash rclone
COPY scripts/backup.sh /usr/local/bin/backup.sh
COPY scripts/backup-loop.sh /usr/local/bin/backup-loop.sh
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/backup-loop.sh
ENTRYPOINT ["bash", "/usr/local/bin/backup-loop.sh"]
