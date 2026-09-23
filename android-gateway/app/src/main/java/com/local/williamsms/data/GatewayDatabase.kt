package com.local.williamsms.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [BatchEntity::class, MessageEntity::class, CallbackPartEntity::class, IdempotencyEntity::class],
    version = 1,
    exportSchema = true
)
abstract class GatewayDatabase : RoomDatabase() {
    abstract fun gatewayDao(): GatewayDao

    companion object {
        fun create(context: Context): GatewayDatabase = Room.databaseBuilder(
            context.applicationContext,
            GatewayDatabase::class.java,
            "williamsms.db"
        ).build()
    }
}

