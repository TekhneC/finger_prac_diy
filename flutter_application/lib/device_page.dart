part of 'training_app.dart';

class DevicePage extends StatelessWidget {
  const DevicePage(this.input, {super.key});
  final ForceInput input;
  @override
  Widget build(BuildContext context) => CupertinoPageScaffold(
    backgroundColor: mist,
    navigationBar: const CupertinoNavigationBar(middle: Text('测力设备')),
    child: SafeArea(
      child: ListenableBuilder(
        listenable: input,
        builder: (context, _) => ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Container(
              decoration: surface,
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(input.status, style: heading),
                  if (input.name.isNotEmpty) Text(input.name, style: caption),
                  if (input.force case final n?)
                    Text(
                      '${n.toStringAsFixed(2)} N',
                      style: const TextStyle(
                        fontSize: 38,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  const Text(
                    '请先卸下负荷，再去皮。读数连续 0.8 秒在 ±2 N 内即可开始。实测与模拟的训练基准独立保存。',
                    style: caption,
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            if (input.connected)
              CupertinoButton.filled(
                onPressed: input.tare,
                child: const Text('空载去皮'),
              )
            else if (!input.scanning && input.name.isEmpty)
              CupertinoButton.filled(
                onPressed: input.scan,
                child: const Text('搜索蓝牙指力计'),
              ),
            if (input.scanning)
              for (final e in input.devices.entries)
                CupertinoButton(
                  onPressed: () => input.connect(e.key),
                  child: Text('${e.value} · ${e.key.substring(0, 6)}'),
                ),
            if (input.selected)
              CupertinoButton(
                onPressed: input.close,
                child: const Text('断开并使用模拟模式'),
              ),
          ],
        ),
      ),
    ),
  );
}
