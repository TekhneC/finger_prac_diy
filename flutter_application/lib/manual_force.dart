part of 'training_app.dart';

// Session-only test mode. Never substitute simulated readings for BLE.
final _manualEnabled = ValueNotifier<bool>(false);

class ManualForceBar extends StatefulWidget {
  const ManualForceBar(this.value, this.changed, {super.key});
  final double value;
  final ValueChanged<double> changed;
  @override
  State<ManualForceBar> createState() => _ManualForceBarState();
}

class _ManualForceBarState extends State<ManualForceBar> {
  static final events = const EventChannel('crimpquest/volume')
      .receiveBroadcastStream();
  StreamSubscription<dynamic>? subscription;
  double get bounded => widget.value.isNaN ? 0 : widget.value.clamp(0.0, 500.0);
  // Volume events can arrive several times before the next parent rebuild.
  late double current = bounded;

  @override
  void didUpdateWidget(ManualForceBar oldWidget) {
    super.didUpdateWidget(oldWidget);
    current = bounded;
  }

  bool unavailable = false;

  @override
  void initState() {
    super.initState();
    if (defaultTargetPlatform != TargetPlatform.iOS) return;
    subscription = events.listen(
      (direction) {
        if (!mounted ||
            ModalRoute.of(context)?.isCurrent != true ||
            WidgetsBinding.instance.lifecycleState !=
                AppLifecycleState.resumed) {
          return;
        }
        if (direction is int) change(current + direction * 25);
      },
      onError: (Object error) {
        if (mounted) setState(() => unavailable = true);
      },
    );
  }

  void change(double n) {
    current = n.clamp(0.0, 500.0).roundToDouble();
    widget.changed(current);
  }

  @override
  void dispose() {
    subscription?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 14),
    color: paper,
    child: Column(
      children: [
        if (unavailable) const Text('无法读取音量，请用滑杆调力', style: caption),
        Row(
          children: [
            SizedBox(
              width: 62,
              child: Text(
                '${bounded.round()} N',
                style: const TextStyle(
                  color: teal,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            Expanded(
              child: CupertinoSlider(
                value: bounded,
                max: 500,
                onChanged: change,
              ),
            ),
            CupertinoButton(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              onPressed: () => change(0),
              child: const Text('卸力'),
            ),
          ],
        ),
      ],
    ),
  );
}
