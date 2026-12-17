part of 'training_app.dart';

class _StretchPage extends StatefulWidget {
  const _StretchPage(this.seconds);
  final int seconds;

  @override
  State<_StretchPage> createState() => _StretchPageState();
}

class _StretchPageState extends State<_StretchPage>
    with WidgetsBindingObserver {
  final clock = WidgetsBinding.instance.samplingClock.stopwatch();
  late int remaining = widget.seconds;
  Timer? timer;
  bool get done => remaining == 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    resume();
    HapticFeedback.mediumImpact();
  }

  void resume() {
    clock.start();
    timer = Timer.periodic(
      const Duration(milliseconds: 200),
      (_) => refreshTime(),
    );
  }

  void refreshTime() {
    if (!clock.isRunning) return;
    final left = math.max(0, widget.seconds - clock.elapsed.inSeconds);
    if (left == remaining) return;
    if (left == 0) {
      timer?.cancel();
      clock.stop();
      HapticFeedback.heavyImpact();
      SystemSound.play(SystemSoundType.click);
    }
    setState(() => remaining = left);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Keep counting across screen locks even if callbacks were suspended.
    if (state == AppLifecycleState.resumed) refreshTime();
  }

  void toggle() {
    if (clock.isRunning) {
      refreshTime();
      clock.stop();
      timer?.cancel();
    } else if (!done) {
      resume();
    }
    setState(() {});
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    timer?.cancel();
    clock.stop();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final running = clock.isRunning;
    final minutes = (remaining ~/ 60).toString().padLeft(2, '0');
    final seconds = (remaining % 60).toString().padLeft(2, '0');
    return CupertinoPageScaffold(
      backgroundColor: mist,
      child: SafeArea(
        child: ListView(
          padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 32),
          children: [
            const Row(
              children: [
                Icon(CupertinoIcons.check_mark_circled_solid, color: teal),
                SizedBox(width: 8),
                Text('训练已保存', style: heading),
              ],
            ),
            const SizedBox(height: 24),
            Container(
              decoration: BoxDecoration(
                color: ink,
                borderRadius: BorderRadius.circular(24),
              ),
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 34),
              child: Column(
                children: [
                  Semantics(
                    liveRegion: true,
                    child: Text(
                      done
                          ? '拉伸时间到'
                          : running
                          ? '训练后拉伸'
                          : '拉伸已暂停',
                      style: const TextStyle(
                        color: mint,
                        fontSize: 21,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  FittedBox(
                    child: Text(
                      '$minutes:$seconds',
                      style: const TextStyle(
                        color: paper,
                        fontSize: 72,
                        fontWeight: FontWeight.bold,
                        fontFeatures: [FontFeature.tabularFigures()],
                      ),
                    ),
                  ),
                  const SizedBox(height: 18),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(5),
                    child: Container(
                      alignment: Alignment.centerLeft,
                      color: teal,
                      child: FractionallySizedBox(
                        widthFactor: remaining / widget.seconds,
                        child: Container(height: 8, color: mint),
                      ),
                    ),
                  ),
                  const SizedBox(height: 24),
                  Text(
                    done ? '本次拉伸计时已结束' : '可以放下或断开指力计，按自己的节奏拉伸。',
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      color: paper,
                      fontSize: 16,
                      height: 1.5,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 28),
            CupertinoButton(
              color: teal,
              onPressed: done ? () => Navigator.pop(context) : toggle,
              child: Text(
                done
                    ? '完成拉伸'
                    : running
                    ? '暂停计时'
                    : '继续计时',
                style: const TextStyle(color: paper),
              ),
            ),
            if (!done)
              CupertinoButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('跳过拉伸', style: TextStyle(color: teal)),
              ),
          ],
        ),
      ),
    );
  }
}
