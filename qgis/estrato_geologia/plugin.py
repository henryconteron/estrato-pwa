from pathlib import Path
from tempfile import TemporaryDirectory
from osgeo import gdal
import hashlib
import json
import re
import zipfile

from qgis.PyQt import sip
from qgis.PyQt.QtCore import QEvent, QObject, QUrl, QSettings, QTimer
from qgis.PyQt.QtWidgets import QApplication, QFileDialog
try:
    from qgis.PyQt.QtGui import QAction
except ImportError:
    from qgis.PyQt.QtWidgets import QAction
from qgis.gui import QgsAttributeForm, QgsMediaWidget, QgsExternalResourceWidget, QgsFileWidget
from qgis.core import QgsEditorWidgetSetup, QgsProject, QgsVectorLayer


def import_package(source, destination):
    destination = Path(destination)
    destination.mkdir(parents=True, exist_ok=True)
    with open(source, 'rb') as stream:
        digest = hashlib.file_digest(stream, 'sha256').hexdigest() if hasattr(hashlib, 'file_digest') else hashlib.sha256(stream.read()).hexdigest()
    if re.fullmatch(r'estrato-geologia-[a-f0-9]{64}', Path(source).stem) and not Path(source).stem.endswith(digest):
        raise ValueError('La descarga aún no coincide con su huella.')
    folder = destination / digest
    gpkg = folder / 'estaciones.gpkg'
    if not gpkg.exists():
        with TemporaryDirectory(dir=destination) as tmp:
            stage = Path(tmp) / 'salida'
            stage.mkdir()
            with zipfile.ZipFile(source) as archive:
                names = archive.namelist()
                if 'estaciones.geojson' not in names or 'mediciones.csv' not in names or len(set(names)) != len(names):
                    raise ValueError('Selecciona un paquete generado por Estrato Geología.')
                if sum(i.file_size for i in archive.infolist()) > 1024**3:
                    raise ValueError('El paquete supera 1 GiB.')
                for name in names:
                    if not re.fullmatch(r'(?:estaciones\.geojson|(?:estaciones|campanas|mediciones|muestras)\.csv|EST-[\w.-]+\.(?:jpg|png|webp|m4a|wav|mp3|ogg|opus|webm|aac))', name):
                        raise ValueError('Nombre de archivo no admitido: ' + name)
                    (stage / name).write_bytes(archive.read(name))
            geo = stage / 'estaciones.geojson'
            data = json.loads(geo.read_text('utf-8'))
            if not data.get('features') or any(f.get('geometry', {}).get('type') != 'Point' for f in data['features']):
                raise ValueError('Se esperaba una capa de estaciones con geometría de puntos.')
            for feature in data['features']:
                props = feature.get('properties', {})
                for key in ('foto_1', 'foto_2', 'foto_3', 'foto_4', 'foto_5', 'audio'):
                    media = props.get(key)
                    if media and (media not in names or not media.startswith('EST-')):
                        raise ValueError('El adjunto de la estación no está en el ZIP.')
            dataset = gdal.VectorTranslate(str(stage / gpkg.name), str(geo),
                                           format='GPKG', layerName='estaciones')
            if dataset is None:
                raise ValueError('No se pudo convertir la capa de estaciones a GeoPackage.')
            dataset.FlushCache()
            dataset = None
            stage.rename(folder)
    return gpkg


class FieldAudioOutput(QObject):
    """Attach a Qt 6 audio output to the recording in an Estrato form."""
    def eventFilter(self, obj, event):
        if event.type() == QEvent.Type.Show and isinstance(obj, QgsAttributeForm):
            self.prepare(obj)
        return False

    @staticmethod
    def prepare(form):
        if not form.layer().customProperty("estrato_geologia/field_audio", False):
            return
        for item in form.findChildren(QObject):
            if item.metaObject().className() != "QgsMediaWidget":
                continue
            player = sip.cast(item, QgsMediaWidget).mediaPlayer()
            if hasattr(player, "setAudioOutput") and player.audioOutput() is None:
                from qgis.PyQt.QtMultimedia import QAudioOutput
                output = QAudioOutput(player)
                player.setAudioOutput(output)
                # Windows may already have tried to load the clip without an output.
                source = player.source()
                if not source.isEmpty():
                    player.setSource(QUrl())
                    player.setSource(source)


class EstratoGeologia:
    def __init__(self, iface):
        self.iface = iface
        self.actions = []
        self.timer = QTimer(iface.mainWindow())
        self.timer.setInterval(60000)
        self.timer.timeout.connect(self.receive)
        self.settings = QSettings()
        self.prefix = 'EstratoGeologia/'

    def initGui(self):
        self.field_audio = FieldAudioOutput()
        QApplication.instance().installEventFilter(self.field_audio)
        for label, callback in [('Importar paquete', self.select), ('Recibir de carpeta sincronizada…', self.configure), ('Desactivar recepción automática', self.disable)]:
            action = QAction(label, self.iface.mainWindow())
            action.triggered.connect(callback)
            self.iface.addPluginToMenu('Estrato Geología', action)
            self.actions.append(action)
        self.timer.start()
        self.receive()

    def unload(self):
        QApplication.instance().removeEventFilter(self.field_audio)
        self.timer.stop()
        for action in self.actions:
            self.iface.removePluginMenu('Estrato Geología', action)
            action.deleteLater()

    def disable(self):
        self.settings.remove(self.prefix + 'inbox')

    def configure(self):
        folder = QFileDialog.getExistingDirectory(self.iface.mainWindow(), 'Carpeta de campaña de Drive para escritorio')
        if folder and self.destination():
            self.settings.setValue(self.prefix + 'inbox', folder)
            self.receive()

    def destination(self):
        root = QgsProject.instance().homePath() or self.settings.value(self.prefix + 'workspace', '')
        if not root:
            root = QFileDialog.getExistingDirectory(self.iface.mainWindow(), 'Carpeta local para las estaciones y evidencias')
        if root:
            self.settings.setValue(self.prefix + 'workspace', root)
            return Path(root) / 'Estrato_Geologia_QGIS'

    def select(self):
        name, _ = QFileDialog.getOpenFileName(self.iface.mainWindow(), 'Paquete geológico', '', 'ZIP (*.zip)')
        if name:
            dest = self.destination()
            if dest:
                self.load(Path(name), dest)

    def receive(self):
        inbox = self.settings.value(self.prefix + 'inbox', '')
        root = QgsProject.instance().homePath() or self.settings.value(self.prefix + 'workspace', '')
        if inbox and root and Path(inbox).is_dir():
            dest = Path(root) / 'Estrato_Geologia_QGIS'
            for path in Path(inbox).glob('estrato-geologia-*.zip'):
                if not (dest / path.stem.removeprefix('estrato-geologia-') / 'estaciones.gpkg').is_file():
                    self.load(path, dest)

    def load(self, source, destination):
        try:
            gpkg = import_package(source, destination)
            uri = str(gpkg) + '|layername=estaciones'
            if any(layer.source() == uri for layer in QgsProject.instance().mapLayers().values()):
                return
            layer = QgsVectorLayer(uri, 'Estrato Geología · ' + gpkg.parent.name[:8], 'ogr')
            if not layer.isValid():
                raise ValueError('GeoPackage inválido.')
            layer.setCustomProperty("estrato_geologia/field_audio", True)
            images = [('foto_' + str(n), QgsExternalResourceWidget.Image) for n in range(1, 6)]
            for field, viewer in images + [('audio', QgsExternalResourceWidget.Audio)]:
                index = layer.fields().indexOf(field)
                if index >= 0:
                    layer.setEditorWidgetSetup(index, QgsEditorWidgetSetup('ExternalResource', {
                        'RelativeStorage': int(QgsFileWidget.RelativeDefaultPath), 'FileWidget': True, 'DefaultRoot': str(gpkg.parent), 'DocumentViewer': int(viewer)}))
            QgsProject.instance().addMapLayer(layer)
        except Exception as error:
            self.iface.messageBar().pushWarning('Estrato Geología', str(error))
