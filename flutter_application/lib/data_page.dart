part of 'training_app.dart';

class DataPage extends StatefulWidget {
  const DataPage({super.key});
  @override
  State<DataPage> createState() => _DataPageState();
}

class _DataPageState extends State<DataPage> {
  static const channel = MethodChannel('crimpquest/files');
  final name = TextEditingController(), weight = TextEditingController();
  String status = '';
  bool busy = true;
  @override
  void initState() {
    super.initState();
    run(() async {
      final p = await TrainingLog.use((s) => s.profile);
      if (mounted) {
        name.text = p['name'] ?? '';
        weight.text = p['kg']?.toString() ?? '';
      }
      return '';
    });
  }

  @override
  void dispose() {
    name.dispose();
    weight.dispose();
    super.dispose();
  }

  Future<void> run(Future<String> Function() task) async {
    setState(() {
      busy = true;
      status = '';
    });
    try {
      status = await task();
    } catch (_) {
      status = '操作失败，请检查文件格式与可用空间';
    }
    if (mounted) setState(() => busy = false);
  }

  Future<String> save() async {
    final kg = double.tryParse(weight.text);
    if (weight.text.isNotEmpty && (kg == null || !kg.isFinite || kg <= 0)) {
      return '请填写有效体重';
    }
    final value = name.text.trim();
    await TrainingLog.use((s) => s.setProfile(value, kg));
    return '个人资料已保存';
  }

  Future<String> backup() async {
    await TrainingLog.pending;
    if (TrainingLog.failed.isNotEmpty) return '请先重试未保存的记录';
    var skipped = 0;
    final content = await TrainingLog.use(
      (s) => s.backup(onCurveSkipped: (_) => skipped++),
    );
    final ok = await channel.invokeMethod<bool>('export', content);
    if (ok != true) return '已取消';
    return skipped == 0 ? '备份已导出' : '备份已导出，$skipped 条曲线缺失或损坏，已保留对应摘要';
  }

  Future<String> restore() async {
    final content = await channel.invokeMethod<String>('import');
    if (content == null) return '已取消';
    await TrainingLog.pending;
    final count = await TrainingLog.use((s) => s.restore(content));
    final p = await TrainingLog.use((s) => s.profile);
    if (mounted) {
      name.text = p['name'] ?? '';
      weight.text = p['kg']?.toString() ?? '';
    }
    return '已导入 $count 条新记录';
  }

  @override
  Widget build(BuildContext context) => CupertinoPageScaffold(
    navigationBar: const CupertinoNavigationBar(middle: Text('个人资料与数据')),
    child: SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Container(
            decoration: surface,
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text('个人资料', style: heading),
                const SizedBox(height: 12),
                CupertinoTextField(
                  decoration: fieldBox,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 11,
                  ),
                  controller: name,
                  placeholder: '昵称（可选）',
                  enabled: !busy,
                ),
                const SizedBox(height: 12),
                CupertinoTextField(
                  decoration: fieldBox,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 11,
                  ),
                  controller: weight,
                  placeholder: '体重（kg，可选）',
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  enabled: !busy,
                ),
                const SizedBox(height: 14),
                CupertinoButton.filled(
                  onPressed: busy ? null : () => run(save),
                  child: const Text('保存资料'),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          CupertinoButton.filled(
            onPressed: () =>
                Navigator.of(context).push(SessionRoute(const ReplayPage())),
            child: const Text('CSV 拉力回放'),
          ),
          if (Platform.isIOS) ...[
            const SizedBox(height: 24),
            Container(
              decoration: surface,
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text('备份与恢复', style: heading),
                  const SizedBox(height: 8),
                  const Text(
                    '备份含个人资料、手动基准、预设、记录和曲线，文件未加密。请在「文件」中选择可信位置，如自己的 iCloud Drive。导入时保留已有记录、资料和同名预设。',
                  ),
                  CupertinoButton(
                    onPressed: busy ? null : () => run(backup),
                    child: const Text('导出备份'),
                  ),
                  CupertinoButton(
                    onPressed: busy ? null : () => run(restore),
                    child: const Text('从文件合并备份'),
                  ),
                ],
              ),
            ),
          ],
          if (busy) const CupertinoActivityIndicator(),
          Text(status),
        ],
      ),
    ),
  );
}

class CurvePage extends StatefulWidget {
  const CurvePage(this.id, {super.key});
  final int id;
  @override
  State<CurvePage> createState() => _CurvePageState();
}

class _CurvePageState extends State<CurvePage> {
  late final data = TrainingLog.use(
    (s) => Samples.decode(s.curve(widget.id).readAsBytesSync()).toList(),
  );
  @override
  Widget build(BuildContext context) => CupertinoPageScaffold(
    navigationBar: const CupertinoNavigationBar(middle: Text('拉力曲线')),
    child: SafeArea(
      child: FutureBuilder(
        future: data,
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            return const Center(child: Text('曲线缺失或损坏，摘要仍可查看'));
          }
          final points = snapshot.data;
          if (points == null) {
            return const Center(child: CupertinoActivityIndicator());
          }
          if (points.isEmpty) return const Center(child: Text('无采样'));
          final peak = points.map((e) => e.$2).reduce(math.max);
          return ListView(
            padding: const EdgeInsets.all(18),
            children: [
              const Text('峰值拉力', style: caption),
              Text(
                '${peak.toStringAsFixed(1)} N',
                style: const TextStyle(
                  fontSize: 40,
                  fontWeight: FontWeight.w700,
                ),
              ),
              Text('${points.length} 个采样点', style: caption),
              const SizedBox(height: 18),
              Container(
                decoration: BoxDecoration(
                  color: ink,
                  borderRadius: BorderRadius.circular(20),
                ),
                height: 240,
                padding: const EdgeInsets.all(10),
                child: CustomPaint(painter: _Timeline(points, peak)),
              ),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  for (final t in [points.first.$1, points.last.$1])
                    Text('${(t / 1e6).toStringAsFixed(2)} 秒'),
                ],
              ),
            ],
          );
        },
      ),
    ),
  );
}

class _Timeline extends CustomPainter {
  _Timeline(this.points, this.peak, {this.gapUs = 500000});
  final int gapUs;
  final List<(int, double)> points;
  final double peak;
  @override
  void paint(Canvas canvas, Size size) {
    final duration = math.max(1, points.last.$1 - points.first.$1);
    final path = Path();
    int? prev;
    for (final (t, f) in points) {
      final x = size.width * (t - points.first.$1) / duration,
          y = size.height * (1 - (f / math.max(1, peak)).clamp(0, 1));
      if (prev == null || t - prev > gapUs) {
        path.moveTo(x, y);
      } else {
        path.lineTo(x, y);
      }
      prev = t;
    }
    canvas.drawPath(
      path,
      Paint()
        ..color = mint
        ..strokeWidth = 1.6
        ..style = PaintingStyle.stroke,
    );
  }

  @override
  bool shouldRepaint(_Timeline old) => old.points != points;
}
