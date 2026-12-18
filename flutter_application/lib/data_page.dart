part of 'training_app.dart';

final _resetGeneration = ValueNotifier<int>(0);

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

  Future<void> confirmReset() async {
    FocusScope.of(context).unfocus();
    final reset = await showCupertinoDialog<bool>(
      context: context,
      builder: (ctx) => CupertinoAlertDialog(
        title: const Text('清空所有本机数据？'),
        content: const Text(
          '将永久删除模拟与实测记录、曲线、PB、个人资料、训练基准和预设，包括未保存的记录。已导出到「文件」的备份会保留。',
        ),
        actions: [
          CupertinoDialogAction(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('取消'),
          ),
          CupertinoDialogAction(
            isDestructiveAction: true,
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('确认清空'),
          ),
        ],
      ),
    );
    if (!mounted || reset != true) return;
    await run(() async {
      final prefs = await SharedPreferences.getInstance();
      final leftovers = await TrainingLog.clearLocalData();
      if (mounted) {
        name.clear();
        weight.clear();
      }
      _manualEnabled.value = false;
      _resetGeneration.value++;
      final removed = await Future.wait([
        prefs.remove('edge'),
        prefs.remove('grip'),
      ]);
      if (leftovers > 0 || removed.contains(false)) {
        return '记录已清空，部分文件或偏好未能删除，请重试。';
      }
      return '已清空所有本机数据';
    });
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
          const SizedBox(height: 24),
          CupertinoButton(
            color: paper,
            onPressed: busy ? null : confirmReset,
            child: const Text(
              '清空所有本机数据',
              style: TextStyle(color: CupertinoColors.systemRed),
            ),
          ),
          const SizedBox(height: 12),
          if (busy) const CupertinoActivityIndicator(),
          Text(status),
        ],
      ),
    ),
  );
}

class CurvePage extends StatefulWidget {
  const CurvePage(this.row, {super.key});
  final Fields row;
  @override
  State<CurvePage> createState() => _CurvePageState();
}

class _CurvePageState extends State<CurvePage> {
  late final data = TrainingLog.use(
    (s) => Samples.decode(s.curve(widget.row['id']).readAsBytesSync()).toList(),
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
          return _ReviewCurve(points, widget.row);
        },
      ),
    ),
  );
}

class _ReviewCurve extends StatefulWidget {
  const _ReviewCurve(this.points, this.row);
  final List<Reading> points;
  final Fields row;
  @override
  State<_ReviewCurve> createState() => _ReviewCurveState();
}

class _ReviewCurveState extends State<_ReviewCurve> {
  late final points = widget.points;
  late final pulls = (widget.row['report']?['pulls'] as List? ?? [])
      .whereType<Fields>()
      .toList();
  late final peak = points.reduce((a, b) => a.$2 >= b.$2 ? a : b);
  late final gap = widget.row['source'] == 'ble' ? ForceCsv.gapUs : 500000;
  late final gaps = [
    for (int i = 1; i < points.length; i++)
      if (points[i].$1 - points[i - 1].$1 > gap) points[i - 1].$1,
  ];
  final scroll = ScrollController();
  int cursor = 0;
  Timer? timer;
  String status = '';
  @override
  void dispose() {
    scroll.dispose();
    timer?.cancel();
    super.dispose();
  }

  void seek(int us, {bool next = false}) {
    int lo = 0, hi = points.length;
    while (hi - lo > 1) {
      final m = (lo + hi) ~/ 2;
      if (points[m].$1 <= us) {
        lo = m;
      } else {
        hi = m;
      }
    }
    setState(() {
      cursor = next && points[lo].$1 < us && hi < points.length ? hi : lo;
      if (cursor == points.length - 1) {
        timer?.cancel();
        timer = null;
      }
    });
  }

  void play() {
    if (timer != null) {
      timer!.cancel();
      setState(() => timer = null);
      return;
    }
    if (cursor == points.length - 1) cursor = 0;
    final start = points[cursor].$1;
    final watch = WidgetsBinding.instance.samplingClock.stopwatch()..start();
    setState(
      () => timer = Timer.periodic(
        const Duration(milliseconds: 50),
        (_) => seek(start + watch.elapsedMicroseconds),
      ),
    );
  }

  Future<void> export() async {
    try {
      final text = await compute(curveCsv, points);
      if (!mounted) return;
      final ok = await _DataPageState.channel.invokeMethod<bool>(
        'exportCsv',
        text,
      );
      status = ok == true ? 'CSV 已导出' : '取消导出';
    } catch (_) {
      status = '导出失败，请检查可用空间';
    }
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final (us, n) = points[cursor];
    final pull = pulls
        .where(
          (p) =>
              p['startMs'] <= us ~/ 1000 &&
              us ~/ 1000 < p['startMs'] + p['durationMs'],
        )
        .firstOrNull;
    final missing =
        cursor + 1 < points.length && points[cursor + 1].$1 - us > gap;
    return ListView(
      controller: scroll,
      padding: const EdgeInsets.all(16),
      children: [
        Text(
          '${sourceLabel(widget.row["source"])} · ${points.length} 点 · ${gaps.length} 处缺口',
          style: caption,
        ),
        Text(
          '峰值 ${peak.$2.toStringAsFixed(1)} N · ${(peak.$1 / 1e6).toStringAsFixed(3)} s',
          style: heading,
        ),
        if (points.length > 1) ...[
          const SizedBox(height: 14),
          Container(
            color: ink,
            height: 220,
            child: Stack(
              fit: StackFit.expand,
              children: [
                RepaintBoundary(
                  child: CustomPaint(
                    painter: _Timeline(
                      points,
                      peak.$2,
                      gapUs: gap,
                      pulls: pulls,
                    ),
                  ),
                ),
                Align(
                  alignment: Alignment(
                    2 *
                            (us - points.first.$1) /
                            math.max(1, points.last.$1 - points.first.$1) -
                        1,
                    0,
                  ),
                  child: Container(width: 2, color: paper),
                ),
              ],
            ),
          ),
          CupertinoSlider(
            value: us.toDouble(),
            min: points.first.$1.toDouble(),
            max: points.last.$1.toDouble(),
            onChanged: (v) {
              if (timer != null) play();
              seek(v.round());
            },
          ),
          Row(
            children: [
              CupertinoButton(
                onPressed: play,
                child: Text(timer == null ? '播放' : '暂停'),
              ),
              Expanded(
                child: Text(
                  '${(us / 1e6).toStringAsFixed(3)} s · ${n.toStringAsFixed(1)} N${missing ? " · 后续缺口" : ""}',
                ),
              ),
              if (Platform.isIOS)
                CupertinoButton(onPressed: export, child: const Text('导出 CSV')),
            ],
          ),
          if (status.isNotEmpty) Text(status),
        ],
        if (pulls.isNotEmpty) ...[
          const Text('绿色为实测或模拟拉力，蓝色为目标或参考范围，橙线为单侧限值。', style: caption),
          Text(
            pull == null
                ? '休息或换手'
                : '${pull["hand"]} · 第 ${pull["rep"]} 次  ${[
                    for (final k in ["targetN", "referenceN", "lowerN", "upperN"])
                      if (pull[k] != null) "${const {"targetN": "目标", "referenceN": "参考", "lowerN": "下限", "upperN": "上限"}[k]} ${pull[k].toStringAsFixed(1)} N",
                  ].join(" · ")}',
          ),
          const SizedBox(height: 16),
          for (final line in setSummaries(pulls)) Text(line, style: caption),
          const SizedBox(height: 12),
          const Text('逐次回看', style: heading),
          for (final p in pulls)
            CupertinoButton(
              alignment: Alignment.centerLeft,
              padding: EdgeInsets.zero,
              onPressed: () {
                if (timer != null) play();
                seek(p['startMs'] * 1000, next: true);
                scroll.jumpTo(0);
              },
              child: Text(
                '${p["hand"]} · ${p["set"]} 组 ${p["rep"]} 次 · 峰值 ${p["peakN"]?.toStringAsFixed(1) ?? "—"} N',
              ),
            ),
        ],
      ],
    );
  }
}

class _Timeline extends CustomPainter {
  _Timeline(
    this.points,
    this.peak, {
    this.gapUs = 500000,
    this.pulls = const [],
  });
  final int gapUs;
  final List<Fields> pulls;
  final List<(int, double)> points;
  final double peak;
  @override
  void paint(Canvas canvas, Size size) {
    final duration = math.max(1, points.last.$1 - points.first.$1);
    double high = math.max(1, peak), low = 0;
    for (final p in points) {
      low = math.min(low, p.$2);
    }
    for (final p in pulls) {
      for (final key in ['upperN', 'lowerN', 'targetN', 'referenceN']) {
        if (p[key] is num) high = math.max(high, (p[key] as num).toDouble());
      }
    }
    double yOf(num n) => size.height * (1 - (n - low) / (high - low));
    for (final p in pulls) {
      final double x =
          size.width * (p['startMs'] * 1000 - points.first.$1) / duration;
      final double end = x + size.width * p['durationMs'] * 1000 / duration;
      if (p['lowerN'] != null && p['upperN'] != null) {
        canvas.drawRect(
          Rect.fromLTRB(x, yOf(p['upperN']), end, yOf(p['lowerN'])),
          Paint()..color = const Color(0x664599ff),
        );
      } else {
        final bound = p['lowerN'] ?? p['upperN'];
        if (bound != null) {
          canvas.drawLine(
            Offset(x, yOf(bound)),
            Offset(end, yOf(bound)),
            Paint()
              ..color = const Color(0xffffad84)
              ..strokeWidth = 2,
          );
        }
      }
      final target = p['targetN'] ?? p['referenceN'];
      if (target != null) {
        canvas.drawLine(
          Offset(x, yOf(target)),
          Offset(end, yOf(target)),
          Paint()
            ..color = const Color(0xff8bdcff)
            ..strokeWidth = 2,
        );
      }
    }
    final path = Path();
    int? prev;
    for (final (t, f) in points) {
      final x = size.width * (t - points.first.$1) / duration, y = yOf(f);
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
  bool shouldRepaint(_Timeline old) =>
      old.points != points ||
      old.pulls != pulls ||
      old.gapUs != gapUs ||
      old.peak != peak;
}
