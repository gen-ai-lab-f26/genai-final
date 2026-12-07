"""
Rebuilds models/measures.onnx from MeasureDetector's published TensorFlow graph.
Needs: pip install tensorflow tf2onnx onnx   (Python 3.10-3.12)
  curl -LO https://github.com/OMR-Research/MeasureDetector/releases/download/v1.0/2019-05-16_faster-rcnn-resnet50.pb
  python scripts/convert-model.py 2019-05-16_faster-rcnn-resnet50.pb models/measures.onnx
"""
import subprocess, sys, onnx

src, dst = sys.argv[1], sys.argv[2]
tmp = dst + '.raw.onnx'
subprocess.run([sys.executable, '-m', 'tf2onnx.convert', '--graphdef', src, '--inputs', 'image_tensor:0',
                '--outputs', 'num_detections:0,detection_boxes:0,detection_scores:0,detection_classes:0',
                '--opset', '13', '--output', tmp], check=True)
m = onnx.load(tmp)
# tf2onnx keeps TF's SAME padding on a 1x1, stride-2 max pool; for an even input that asks for
# negative padding, which ONNX Runtime rejects. A 1x1 kernel with VALID padding gives the same output.
for n in m.graph.node:
    if n.op_type == 'MaxPool' and [list(a.ints) for a in n.attribute if a.name == 'kernel_shape'] == [[1, 1]]:
        for a in n.attribute:
            if a.name == 'auto_pad':
                a.s = b'VALID'
onnx.save(m, dst)
print('saved', dst)
