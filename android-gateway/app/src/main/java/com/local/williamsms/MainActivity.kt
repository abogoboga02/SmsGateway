package com.local.williamsms

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.telephony.TelephonyManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewmodel.compose.viewModel
import com.local.williamsms.sms.ActiveSim

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val graph = (application as WilliamSmsApplication).graph
        setContent {
            WilliamSmsTheme {
                val gatewayViewModel: GatewayViewModel = viewModel(factory = object : ViewModelProvider.Factory {
                    @Suppress("UNCHECKED_CAST")
                    override fun <T : ViewModel> create(modelClass: Class<T>): T = GatewayViewModel(graph) as T
                })
                GatewayApp(gatewayViewModel)
            }
        }
    }
}

@Composable
private fun WilliamSmsTheme(content: @Composable () -> Unit) {
    val colors = androidx.compose.material3.lightColorScheme(
        primary = Color(0xFF176B4D),
        onPrimary = Color.White,
        background = Color(0xFFF7F5EF),
        onBackground = Color(0xFF1F2926),
        surface = Color.White,
        onSurface = Color(0xFF1F2926),
        error = Color(0xFF8F2727),
        onError = Color.White
    )
    MaterialTheme(colorScheme = colors, typography = androidx.compose.material3.Typography(), content = content)
}

@Composable
private fun GatewayApp(viewModel: GatewayViewModel) {
    val context = LocalContext.current
    val gateway by viewModel.gatewayState.collectAsState()
    val sims by viewModel.activeSims.collectAsState()
    val apiKey by viewModel.apiKey.collectAsState()
    val operationMessage by viewModel.operationMessage.collectAsState()
    val smsCapabilityReported = remember { reportsSmsCapability(context) }
    var permissionsGranted by remember { mutableStateOf(hasRequiredPermissions(context)) }
    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        permissionsGranted = hasRequiredPermissions(context)
        viewModel.refreshSims()
    }

    if (apiKey != null) {
        ApiKeyDialog(
            apiKey = apiKey.orEmpty(),
            onCopy = {
                val clipboard = context.getSystemService(ClipboardManager::class.java)
                clipboard.setPrimaryClip(ClipData.newPlainText("WilliamSMS API key", apiKey.orEmpty()))
            },
            onDismiss = viewModel::dismissApiKey
        )
    }

    Scaffold(containerColor = MaterialTheme.colorScheme.background) { padding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding).navigationBarsPadding(),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("WilliamSMS", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                    Text("Gateway SMS lokal", color = Color(0xFF55625D))
                }
            }
            if (!smsCapabilityReported) {
                item {
                    StateSurface(
                        title = "Dukungan SMS belum terdeteksi",
                        body = "Android atau pabrikan HP tidak melaporkan kemampuan SMS. Anda tetap dapat memberi izin dan mencoba SMS uji. Jika modem memang tidak mendukung, pengiriman akan gagal dengan status yang jelas."
                    ) { Text("Pastikan HP memiliki SIM aktif dan layanan SMS operator.") }
                }
            }
            if (!permissionsGranted) {
                item {
                    StateSurface(
                        title = "Izin diperlukan",
                        body = "Berikan izin SMS, status SIM, dan notifikasi agar gateway dapat bekerja dan menampilkan statusnya."
                    ) {
                        Button(onClick = { permissionLauncher.launch(requiredPermissions()) }, modifier = Modifier.sizeIn(minHeight = 48.dp)) {
                            Text("Berikan izin")
                        }
                    }
                }
            }
            item {
                GatewayStatusCard(
                    running = gateway.running,
                    ipAddress = viewModel.ipAddress,
                    port = viewModel.port,
                    queueCount = gateway.queueCount,
                    unknownCount = gateway.unknownCount,
                    sims = sims,
                    permissionsGranted = permissionsGranted,
                    onStart = { viewModel.startGateway(context) },
                    onStop = { viewModel.stopGateway(context) }
                )
            }
            if (operationMessage != null) {
                item {
                    StateSurface("Status operasi", operationMessage.orEmpty()) {
                        TextButton(onClick = viewModel::clearMessage) { Text("Tutup pesan") }
                    }
                }
            }
            item {
                TestSmsCard(
                    sims = sims,
                    enabled = permissionsGranted,
                    onSend = { phone, message, slot -> viewModel.sendTest(context, phone, message, slot) }
                )
            }
            item {
                SettingsCard(
                    currentDelay = viewModel.sendDelayMs,
                    currentRetry = viewModel.retryLimit,
                    onSave = viewModel::updateConfig,
                    onRotateKey = viewModel::rotateApiKey
                )
            }
        }
    }
}

@Composable
private fun GatewayStatusCard(
    running: Boolean,
    ipAddress: String,
    port: Int,
    queueCount: Int,
    unknownCount: Int,
    sims: List<ActiveSim>,
    permissionsGranted: Boolean,
    onStart: () -> Unit,
    onStop: () -> Unit
) {
    FunctionalCard("Status gateway") {
        StatusRow("Gateway", if (running) "BERJALAN" else "BERHENTI")
        StatusRow("IP", ipAddress)
        StatusRow("Port", port.toString())
        StatusRow("Antrean", queueCount.toString())
        StatusRow("Status belum pasti", unknownCount.toString())
        StatusRow("SIM", sims.joinToString { "SIM ${it.slot}: ${it.carrierName.ifBlank { "Aktif" }}" }.ifBlank { "Tidak ada SIM aktif" })
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
            Button(
                onClick = onStart,
                enabled = permissionsGranted && !running,
                modifier = Modifier.weight(1f).sizeIn(minHeight = 48.dp)
            ) { Text("Mulai Gateway") }
            OutlinedButton(
                onClick = onStop,
                enabled = running,
                modifier = Modifier.weight(1f).sizeIn(minHeight = 48.dp)
            ) { Text("Stop Gateway") }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TestSmsCard(sims: List<ActiveSim>, enabled: Boolean, onSend: (String, String, Int) -> Unit) {
    var phone by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    var selectedSlot by remember { mutableStateOf(1) }
    var expanded by remember { mutableStateOf(false) }
    FunctionalCard("Kirim SMS uji") {
        OutlinedTextField(
            value = phone,
            onValueChange = { phone = it },
            label = { Text("Nomor penerima") },
            placeholder = { Text("081234567890") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
            singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
            value = message,
            onValueChange = { message = it },
            label = { Text("Pesan") },
            minLines = 3,
            maxLines = 8,
            modifier = Modifier.fillMaxWidth()
        )
        ExposedDropdownMenuBox(expanded = expanded, onExpandedChange = { expanded = !expanded }) {
            OutlinedTextField(
                value = "SIM $selectedSlot",
                onValueChange = {},
                readOnly = true,
                label = { Text("SIM") },
                trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded) },
                modifier = Modifier.menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable, enabled = true).fillMaxWidth()
            )
            ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                sims.forEach { sim ->
                    DropdownMenuItem(
                        text = { Text("SIM ${sim.slot}: ${sim.carrierName.ifBlank { "Aktif" }}") },
                        onClick = { selectedSlot = sim.slot; expanded = false }
                    )
                }
            }
        }
        Button(
            onClick = { onSend(phone, message, selectedSlot) },
            enabled = enabled && sims.any { it.slot == selectedSlot } && phone.isNotBlank() && message.isNotBlank(),
            modifier = Modifier.fillMaxWidth().sizeIn(minHeight = 48.dp)
        ) { Text("Masukkan SMS ke antrean") }
    }
}

@Composable
private fun SettingsCard(currentDelay: Long, currentRetry: Int, onSave: (Long, Int) -> Unit, onRotateKey: () -> Unit) {
    var delay by remember { mutableStateOf(currentDelay.toString()) }
    var retry by remember { mutableStateOf(currentRetry.toString()) }
    var confirmRotate by remember { mutableStateOf(false) }
    FunctionalCard("Pengaturan antrean") {
        OutlinedTextField(
            value = delay,
            onValueChange = { delay = it.filter(Char::isDigit) },
            label = { Text("Delay antar-SMS, milidetik") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
            value = retry,
            onValueChange = { retry = it.filter(Char::isDigit) },
            label = { Text("Retry tambahan") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            modifier = Modifier.fillMaxWidth()
        )
        Button(
            onClick = { onSave(delay.toLongOrNull() ?: 0L, retry.toIntOrNull() ?: -1) },
            modifier = Modifier.fillMaxWidth().sizeIn(minHeight = 48.dp)
        ) { Text("Simpan pengaturan antrean") }
        OutlinedButton(
            onClick = { confirmRotate = true },
            modifier = Modifier.fillMaxWidth().sizeIn(minHeight = 48.dp)
        ) { Text("Rotasi API key") }
    }
    if (confirmRotate) {
        AlertDialog(
            onDismissRequest = { confirmRotate = false },
            title = { Text("Rotasi API key?") },
            text = { Text("Client laptop berhenti terhubung sampai key baru disimpan di pengaturan laptop.") },
            confirmButton = {
                Button(onClick = { confirmRotate = false; onRotateKey() }) { Text("Rotasi key") }
            },
            dismissButton = { TextButton(onClick = { confirmRotate = false }) { Text("Batal") } }
        )
    }
}

@Composable
private fun FunctionalCard(title: String, content: @Composable ColumnScope.() -> Unit) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        border = BorderStroke(1.dp, Color(0xFFAEB8B2)),
        colors = CardDefaults.cardColors(containerColor = Color.White)
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            content()
        }
    }
}

@Composable
private fun StatusRow(label: String, value: String) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, color = Color(0xFF55625D))
        Text(value, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(start = 16.dp))
    }
}

@Composable
private fun StateSurface(title: String, body: String, action: @Composable () -> Unit) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        border = BorderStroke(1.dp, Color(0xFF65716C)),
        color = Color.White,
        shape = MaterialTheme.shapes.small
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(title, fontWeight = FontWeight.Bold)
            Text(body)
            action()
        }
    }
}

@Composable
private fun ApiKeyDialog(apiKey: String, onCopy: () -> Unit, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = {},
        title = { Text("Simpan API key") },
        text = {
            Column(modifier = Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Key ini hanya ditampilkan sekarang. Salin ke pengaturan WilliamSMS Control di laptop.")
                Text(apiKey, fontWeight = FontWeight.Bold)
            }
        },
        confirmButton = { Button(onClick = onCopy) { Text("Salin key") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Sudah disimpan") } }
    )
}

private fun requiredPermissions(): Array<String> = buildList {
    add(Manifest.permission.SEND_SMS)
    add(Manifest.permission.READ_PHONE_STATE)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) add(Manifest.permission.POST_NOTIFICATIONS)
}.toTypedArray()

private fun hasRequiredPermissions(context: Context): Boolean = requiredPermissions().all {
    ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED
}

private fun reportsSmsCapability(context: Context): Boolean {
    val telephonyManager = context.getSystemService(TelephonyManager::class.java) ?: return false
    return runCatching {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            telephonyManager.isDeviceSmsCapable
        } else {
            @Suppress("DEPRECATION")
            telephonyManager.isSmsCapable
        }
    }.getOrDefault(false)
}
