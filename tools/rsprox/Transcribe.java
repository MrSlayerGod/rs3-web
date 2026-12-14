// Transcribes RS3 RSProx captures (.bin) to text (.txt next to each), using the RSProx install on this machine.
// RSProx's own `tostring` CLI only handles OSRS recordings; its RS3 transcriber is reachable as a class.
// Nothing from RSProx is part of this repository: the classpath is the user's ~/.rsprox/launcher/repository.
// Usage: see transcribe.sh.
import java.nio.file.*;
import net.rsprox.proxy.binary.BinaryBlob;
import net.rsprox.proxy.config.RSProxKt;
import net.rsprox.proxy.filters.DefaultPropertyFilterSetStore;
import net.rsprox.proxy.settings.DefaultSettingSetStore;
import net.rsprox.proxy.rs3.binary.Rs3BinaryTranscriber;
import net.rsprox.proxy.util.TranscribeCallback;
import net.rsprox.proxy.cli.TranscribeCommand;
import net.rsprox.shared.filters.PropertyFilter;

public class Transcribe {
  public static void main(String[] args) throws Exception {
    // RSProx's own choice, and the rebuilds of the scene, which are off by default: without them nobody knows what the camera's numbers count from.
    // The set is in a directory of its own, so that the filters in the RSProx window stay as they are.
    var filters = DefaultPropertyFilterSetStore.Companion.load(Files.createTempDirectory("rsprox-filters"));
    var set = filters.create("captures");
    set.setDefaults();
    for (var filter : PropertyFilter.values()) if (filter.name().contains("REBUILD")) set.set(filter, true);
    filters.setActive(filters.getSize() - 1);
    var settings = DefaultSettingSetStore.Companion.load(RSProxKt.getSETTINGS_DIRECTORY());
    for (String a : args) {
      Path bin = Paths.get(a);
      BinaryBlob blob = BinaryBlob.Companion.decode(bin, filters, settings);
      Rs3BinaryTranscriber.INSTANCE.transcribe(bin, blob, filters, settings, new TranscribeCallback() {
        public void indeterminate(String m) {}
        public void report(int pct, String m) {}
        public boolean isCancelled() { return false; }
      });
      System.out.println(bin.getFileName() + " -> " + TranscribeCommand.Companion.transcriptPath(bin));
    }
  }
}
