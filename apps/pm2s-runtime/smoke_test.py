from __future__ import annotations

from main import PerformanceEvent, infer_context, load_sessions


def main() -> None:
    events = [
        PerformanceEvent(eventId=f"smoke-{index}", instrumentIndex=0, pitch=pitch,
                        velocity=85, startSeconds=index * 0.5, endSeconds=index * 0.5 + 0.35)
        for index, pitch in enumerate([60, 64, 67, 72, 76, 79])
    ]
    result = infer_context(events, load_sessions())
    if len(result["events"]) != len(events):
        raise RuntimeError("PM2S did not return context for every input event")
    if {item["eventId"] for item in result["events"]} != {item.eventId for item in events}:
        raise RuntimeError("PM2S event identity mapping was not preserved")
    print(f"PM2S ONNX CPU smoke test passed for {len(events)} performance events.")


if __name__ == "__main__":
    main()
