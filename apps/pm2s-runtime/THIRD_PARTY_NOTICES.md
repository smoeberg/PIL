# Third-party notices

## PM2S source

The PM2S model architecture and reference implementation are from
[cheriell/PM2S](https://github.com/cheriell/PM2S), copyright 2022 Lele Liu,
licensed under the MIT License. PIL's runtime implements the small
531-feature note-sequence encoder described in that project; it does not
vendor the upstream Python package or its downloader.

MIT License

Copyright (c) 2022 Lele Liu

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## PM2S ONNX checkpoints

The four PM2S ONNX checkpoints are published by
[bulpara/piano-to-score-onnx](https://huggingface.co/bulpara/piano-to-score-onnx)
and identify the original PM2S checkpoints from Zenodo record 10520196.
The model card identifies these checkpoints as licensed under Creative
Commons Attribution 4.0 International (CC BY 4.0). Attribution:
Lele Liu, Qiuqiang Kong, Veronica Morfi and Emmanouil Benetos,
"Performance MIDI-to-Score Conversion by Neural Beat Tracking",
ISMIR 2022. The checkpoint files are pinned and SHA-256 verified by
`download_models.py`.

CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
