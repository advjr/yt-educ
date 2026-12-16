#!/bin/sh
# Frames from a finished video: sh scripts/final-sheet.sh output/day-03 out.png
dir=$1; out=$2
dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$dir/final.mp4")
ffmpeg -v error -y -i "$dir/final.mp4" -vf "fps=8/$dur,scale=270:480,tile=8x1:padding=4" -frames:v 1 "$out"
