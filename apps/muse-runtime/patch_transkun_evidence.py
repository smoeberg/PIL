"""Apply the PIL event-evidence patch to the pinned Transkun checkout.

The patch is intentionally exact: the Docker build fails if the pinned upstream
source no longer matches the reviewed context, rather than silently dropping
provenance when Transkun is upgraded.
"""
from pathlib import Path


def replace_once(path: Path, old: str, new: str) -> None:
    source = path.read_text()
    count = source.count(old)
    if count != 1:
        raise RuntimeError(f"Expected exactly one patch location in {path}, found {count}.")
    path.write_text(source.replace(old, new))


root = Path("/opt/transkun/transkun")
model_path = root / "ModelTransformer.py"
replace_once(
    model_path,
    """        if onsetBound is not None:
            path = [[e for e in _ if e[0]<onsetBound] for _ in path]
        
""",
    """        if onsetBound is not None:
            path = [[e for e in _ if e[0]<onsetBound] for _ in path]

        # Raw CRF inclusion marginals are evidence about the decoded intervals,
        # not calibrated note confidence. Keep the exact interval/track mapping.
        from crf_marginals import decoded_interval_marginals
        intervalMarginals = decoded_interval_marginals(
            crfBatch.score, crfBatch.noiseScore, path, forcedStartPos
        )

""",
)
replace_once(
    model_path,
    """                    curNote = Note(
                         start = start,
                         end = end,
                         pitch = eventType,
                         velocity = curVelocity,
                         hasOnset = hasOnset,
                         hasOffset = hasOffset)
                    
                    notes[idx].append(curNote)
""",
    """                    curNote = Note(
                         start = start,
                         end = end,
                         pitch = eventType,
                         velocity = curVelocity,
                         hasOnset = hasOnset,
                         hasOffset = hasOffset)
                    curNote.pilCrfEvidence = [{
                        "beginFrame": int(aInterval[0]),
                        "endFrame": int(aInterval[1]),
                        "trackIndex": int(idx*nSymbols+j),
                        "forcedStartFrame": int(forcedStartPos[idx*nSymbols+j]) if forcedStartPos is not None else 0,
                        "hasOnset": bool(hasOnset),
                        "hasOffset": bool(hasOffset),
                        "rawMarginal": float(intervalMarginals[idx*nSymbols+j][k]["rawMarginal"]),
                    }]

                    notes[idx].append(curNote)
""",
)
replace_once(
    model_path,
    """        for i in range(0, nSample, stepSize):
            # t1 = time.time()
""",
    """        for segmentIndex, i in enumerate(range(0, nSample, stepSize)):
            # t1 = time.time()
""",
)
replace_once(
    model_path,
    """            curEvents, lastP = self.transcribeFrames(curFrames.unsqueeze(0), forcedStartPos = startPos, velocityCriteron = "hamming", onsetBound= onsetBound, lastFrameIdx = lastFrameIdx)
            curEvents = curEvents[0]


            startPos = []
""",
    """            curEvents, lastP = self.transcribeFrames(curFrames.unsqueeze(0), forcedStartPos = startPos, velocityCriteron = "hamming", onsetBound= onsetBound, lastFrameIdx = lastFrameIdx)
            curEvents = curEvents[0]
            for event in curEvents:
                event.pilCrfEvidence = [
                    {**item, "segmentIndex": segmentIndex}
                    for item in getattr(event, "pilCrfEvidence", [])
                ]

            startPos = []
""",
)
replace_once(
    model_path,
    """                                eventsByType[e.pitch][-1].end = max(e.end, last_e.end)
                                # eventsByType[e.pitch][-1].end = max(e.end, last_e.end)

                            continue
""",
    """                                eventsByType[e.pitch][-1].end = max(e.end, last_e.end)
                                # Preserve every segment interval contributing to
                                # this merged event; never average raw marginals.
                                last_e.pilCrfEvidence = (
                                    getattr(last_e, "pilCrfEvidence", [])
                                    + getattr(e, "pilCrfEvidence", [])
                                )

                            continue
""",
)

cli_path = root / "transcribe.py"
replace_once(
    cli_path,
    """    notesEst = model.transcribe(x, stepInSecond=args.segmentHopSize, segmentSizeInSecond=args.segmentSize, discardSecondHalf=False)

    outputMidi = writeMidi(notesEst)
""",
    """    notesEst = model.transcribe(x, stepInSecond=args.segmentHopSize, segmentSizeInSecond=args.segmentSize, discardSecondHalf=False)

    # Optional sidecar preserves the provenance of final MIDI notes after
    # segment overlap/merge handling. Raw marginals are not calibrated scores.
    import json
    import os
    evidencePath = os.environ.get("PIL_TRANSKUN_EVIDENCE_PATH")
    if evidencePath:
        evidence = [{
            "pitch": int(note.pitch),
            "startSeconds": float(note.start),
            "endSeconds": float(note.end),
            "sourceIntervals": getattr(note, "pilCrfEvidence", []),
        } for note in notesEst]
        with open(evidencePath, "w", encoding="utf-8") as evidenceFile:
            json.dump(evidence, evidenceFile, allow_nan=False)

    outputMidi = writeMidi(notesEst)
""",
)
print("Applied PIL Transkun event-evidence patch.")
