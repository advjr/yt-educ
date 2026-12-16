#!/bin/sh
# Small TikTok copy (under 10 MB, so it can be attached to Cowork's Chrome side panel).
#   sh scripts/tiktok-copy.sh output/day-03/final.mp4 out.mp4 [maxMB]
# Two-pass H.264 at 720x1280 sized to fit, AAC 96k audio.
set -e
in=$1; out=$2; max=${3:-9.4}
dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$in")
vb=$(node -e "console.log(Math.floor(($max*8*1024*1024/$dur)/1000) - 100)")
log=$(mktemp -u)
ffmpeg -v error -y -i "$in" -vf "scale=720:1280:flags=lanczos" -c:v libx264 -preset slow -b:v ${vb}k -maxrate $((vb*2))k -bufsize $((vb*4))k -pass 1 -passlogfile "$log" -an -f mp4 /dev/null
ffmpeg -v error -y -i "$in" -vf "scale=720:1280:flags=lanczos" -c:v libx264 -preset slow -b:v ${vb}k -maxrate $((vb*2))k -bufsize $((vb*4))k -pass 2 -passlogfile "$log" -c:a aac -b:a 96k -movflags +faststart "$out"
rm -f "$log"*
echo "$out $(($(stat -c %s "$out") / 1024)) KB, video ${vb}k"
