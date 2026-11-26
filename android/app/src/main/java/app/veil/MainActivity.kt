package app.veil

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.viewmodel.compose.viewModel
import app.veil.ui.VeilRoot
import app.veil.ui.VeilTheme
import app.veil.ui.VeilViewModel

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            VeilTheme {
                val vm: VeilViewModel = viewModel()
                VeilRoot(vm)
            }
        }
    }
}
