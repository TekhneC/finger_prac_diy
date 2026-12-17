import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter/services.dart';

import 'training/interval_protocol.dart';
import 'training_app.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  IntervalProtocol.load(await rootBundle.loadString(IntervalProtocol.asset));
  runApp(const TrainingApp());
}
