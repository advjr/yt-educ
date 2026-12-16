#!/bin/sh
# Contact sheet of a video's stills: sh scripts/contact.sh output/day-03 out.png [cols]
dir=$1; out=$2; cols=${3:-7}
n=$(ls "$dir"/shots/S*.png | wc -l); rows=$(( (n + cols - 1) / cols ))
ffmpeg -v error -y -pattern_type glob -i "$dir/shots/S*.png" -vf "scale=188:336,drawtext=text='%{eif\:n+1\:d}':x=6:y=6:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.6,tile=${cols}x${rows}:padding=3" -frames:v 1 "$out" 2>/dev/null || \
ffmpeg -v error -y -i "$dir/shots/S%02d.png" -vf "scale=188:336,tile=${cols}x${rows}:padding=3" -frames:v 1 "$out"
